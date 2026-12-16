// MERCURY — Overlay panel: browser menu / bookmarks / downloads / history /
// settings. All rows are real, wired actions (no decorative mockups).
#include "src/ui/overlay_panel_view.h"

#include <string>

#include "include/cef_task.h"
#include "include/views/cef_box_layout.h"
#include "include/views/cef_panel.h"
#include "src/app/home_page.h"
#include "src/app/mercury_client.h"
#include "src/bookmarks/bookmarks_service.h"
#include "src/downloads/download_service.h"
#include "src/history/history_service.h"
#include "src/performance/performance_manager.h"
#include "src/privacy/privacy_engine.h"
#include "src/tabs/tab_manager.h"
#include "src/ui/search_engine.h"
#include "src/ui/theme.h"

namespace mercury {
namespace ui {

namespace {

// Panel height is driven by visibility: 0 when hidden (so the root layout
// allocates no space for a closed panel), kOverlayHeight when open.
class OverlayHeightDelegate : public CefPanelDelegate {
 public:
  CefSize GetPreferredSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(800, height_);
  }
  CefSize GetMinimumSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(0, height_);
  }
  CefSize GetMaximumSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(4000, height_);
  }
  void SetHeight(int height) { height_ = height; }

 private:
  int height_ = 0;
  IMPLEMENT_REFCOUNTING(OverlayHeightDelegate);
};

std::string Truncate(const std::string& text, size_t limit) {
  if (text.size() <= limit) {
    return text;
  }
  return text.substr(0, limit - 3) + "...";
}

const char* TitleFor(OverlayPanelView::Kind kind) {
  switch (kind) {
    case OverlayPanelView::Kind::kMenu:
      return "// MENU";
    case OverlayPanelView::Kind::kBookmarks:
      return "// BOOKMARKS";
    case OverlayPanelView::Kind::kDownloads:
      return "// DOWNLOADS";
    case OverlayPanelView::Kind::kHistory:
      return "// HISTORY";
    case OverlayPanelView::Kind::kSettings:
      return "// SETTINGS";
    case OverlayPanelView::Kind::kNone:
    default:
      return "// MERCURY";
  }
}

// Defers overlay contents rebuild out of button-press callbacks: destroying
// the pressed button inside its own callback is a use-after-free in the
// button's post-press handling.
class RebuildTask : public CefTask {
 public:
  explicit RebuildTask(OverlayPanelView* owner) : owner_(owner) {}
  void Execute() override {
    if (owner_) {
      owner_->RebuildOnUiThread();
    }
  }

 private:
  OverlayPanelView* owner_;
  IMPLEMENT_REFCOUNTING(RebuildTask);
};

}  // namespace

OverlayPanelView::OverlayPanelView() {
  height_delegate_ = new OverlayHeightDelegate();
  view_ = CefPanel::CreatePanel(height_delegate_);
  view_->SetBackgroundColor(kSurface);
  view_->SetVisible(false);

  CefBoxLayoutSettings settings;
  settings.horizontal = false;
  settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_STRETCH;
  settings.main_axis_alignment = CEF_AXIS_ALIGNMENT_START;
  CefRefPtr<CefBoxLayout> layout = view_->SetToBoxLayout(settings);

  // Header: title (left, flexible) + close button (right).
  CefRefPtr<CefPanel> header =
      CefPanel::CreatePanel(new ChromeHeightDelegate(26));
  header->SetBackgroundColor(kSurfaceRaised);
  CefBoxLayoutSettings header_settings;
  header_settings.horizontal = true;
  header_settings.inside_border_insets =
      CefInsets(kSpaceM, kSpaceXS, kSpaceM, kSpaceXS);
  header_settings.between_child_spacing = kSpaceS;
  header_settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_CENTER;
  CefRefPtr<CefBoxLayout> header_layout = header->SetToBoxLayout(header_settings);

  title_ = MakeButton("// MERCURY", 0, nullptr, "Panel title");
  StyleButtonOn(title_, kPhosphor, kFontBrand, kSurfaceRaised);
  title_->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_LEFT);
  header->AddChildView(title_);
  header_layout->SetFlexForView(title_, 1);

  CefRefPtr<CefLabelButton> close = MakeButton(
      "[X]", 36, [this]() { Hide(); }, "Close panel");
  StyleButtonOn(close, kAmber, kFontUICompact, kSurfaceRaised);
  header->AddChildView(close);
  view_->AddChildView(header);

  list_ = CefPanel::CreatePanel(nullptr);
  list_->SetBackgroundColor(kSurface);
  CefBoxLayoutSettings list_settings;
  list_settings.horizontal = false;
  list_settings.inside_border_insets =
      CefInsets(kSpaceM, kSpaceS, kSpaceM, kSpaceS);
  list_settings.between_child_spacing = kSpaceXS;
  list_settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_STRETCH;
  list_settings.main_axis_alignment = CEF_AXIS_ALIGNMENT_START;
  CefRefPtr<CefBoxLayout> list_layout = list_->SetToBoxLayout(list_settings);
  view_->AddChildView(list_);
  layout->SetFlexForView(list_, 1);
}

void OverlayPanelView::Show(Kind kind) {
  kind_ = kind;
  open_ = true;
  static_cast<OverlayHeightDelegate*>(height_delegate_.get())
      ->SetHeight(kOverlayHeight);
  view_->SetVisible(true);
  view_->InvalidateLayout();
  ScheduleRebuild();
}

void OverlayPanelView::Toggle(Kind kind) {
  if (open_ && kind_ == kind) {
    Hide();
  } else {
    Show(kind);
  }
}

void OverlayPanelView::Hide() {
  kind_ = Kind::kNone;
  open_ = false;
  if (view_) {
    static_cast<OverlayHeightDelegate*>(height_delegate_.get())->SetHeight(0);
    view_->SetVisible(false);
    view_->InvalidateLayout();
  }
}

void OverlayPanelView::RefreshIfVisible() {
  if (open_) {
    ScheduleRebuild();
  }
}

void OverlayPanelView::ScheduleRebuild() {
  CefPostTask(TID_UI, new RebuildTask(this));
}

void OverlayPanelView::RebuildOnUiThread() {
  if (open_) {
    Rebuild();
  }
}

bool OverlayPanelView::BookmarkActivePage() {
  TabManager::Tab* tab =
      TabManager::Instance().Find(TabManager::Instance().active_id());
  if (!tab) {
    return false;
  }
  const bool web_page = tab->url.rfind("https://", 0) == 0 ||
                        tab->url.rfind("http://", 0) == 0;
  if (!web_page) {
    return false;
  }
  return mercury::bookmarks::BookmarksService::Instance().Add(tab->title,
                                                              tab->url);
}

void OverlayPanelView::NavigateActive(const std::string& url) {
  MercuryClient* client = static_cast<MercuryClient*>(
      TabManager::Instance().ActiveClient().get());
  Hide();
  if (client) {
    client->LoadURL(url);
  }
}

void OverlayPanelView::AddActionRow(const std::string& text,
                                    std::function<void()> callback,
                                    cef_color_t text_color) {
  CefRefPtr<CefLabelButton> row =
      MakeButton(text, 0, std::move(callback), text);
  StyleButton(row, text_color, kFontUICompact);
  row->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_LEFT);
  list_->AddChildView(row);
}

void OverlayPanelView::AddStaticRow(const std::string& text,
                                    cef_color_t text_color) {
  CefRefPtr<CefLabelButton> row = MakeButton(text, 0, nullptr, text);
  StyleButton(row, text_color, kFontUICompact);
  row->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_LEFT);
  list_->AddChildView(row);
}

void OverlayPanelView::AddToggleRow(const std::string& label,
                                    const std::string& state_text,
                                    cef_color_t state_color,
                                    std::function<void()> callback) {
  CefRefPtr<CefPanel> row_panel =
      CefPanel::CreatePanel(new ChromeHeightDelegate(22));
  row_panel->SetBackgroundColor(kSurface);
  CefBoxLayoutSettings row_settings;
  row_settings.horizontal = true;
  row_settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_CENTER;
  row_settings.between_child_spacing = kSpaceS;
  CefRefPtr<CefBoxLayout> row_layout = row_panel->SetToBoxLayout(row_settings);

  CefRefPtr<CefLabelButton> caption =
      MakeButton(label, 0, nullptr, label);
  StyleButton(caption, kText, kFontUICompact);
  caption->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_LEFT);
  row_panel->AddChildView(caption);
  row_layout->SetFlexForView(caption, 1);

  CefRefPtr<CefLabelButton> state =
      MakeButton(state_text, 110, std::move(callback), label + " " + state_text);
  StyleButton(state, state_color, kFontUICompact);
  row_panel->AddChildView(state);

  list_->AddChildView(row_panel);
}

void OverlayPanelView::Rebuild() {
  if (!list_) {
    return;
  }
  list_->RemoveAllChildViews();
  CefBoxLayoutSettings list_settings;
  list_settings.horizontal = false;
  list_settings.inside_border_insets =
      CefInsets(kSpaceM, kSpaceS, kSpaceM, kSpaceS);
  list_settings.between_child_spacing = kSpaceXS;
  list_settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_STRETCH;
  list_settings.main_axis_alignment = CEF_AXIS_ALIGNMENT_START;
  list_->SetToBoxLayout(list_settings);

  if (title_) {
    title_->SetText(TitleFor(kind_));
  }
  switch (kind_) {
    case Kind::kMenu:
      BuildMenu();
      break;
    case Kind::kBookmarks:
      BuildBookmarks();
      break;
    case Kind::kDownloads:
      BuildDownloads();
      break;
    case Kind::kHistory:
      BuildHistory();
      break;
    case Kind::kSettings:
      BuildSettings();
      break;
    case Kind::kNone:
      break;
  }
}

void OverlayPanelView::BuildMenu() {
  TabManager& tabs = TabManager::Instance();
  AddActionRow("[+] New Tab", [&tabs, this]() {
    Hide();
    tabs.CreateTab(HomePageUrl());
  }, kText);
  AddActionRow("[P] New Private Tab", [&tabs, this]() {
    Hide();
    tabs.CreateTab(HomePageUrl(), std::string(), true);
  }, kText);
  AddActionRow("[G+] New Group", [&tabs, this]() {
    Hide();
    tabs.CreateGroup("", kPhosphorMuted);
  }, kText);
  AddActionRow("[x] Close Tab", [&tabs, this]() {
    Hide();
    tabs.CloseTab(tabs.active_id());
  }, kText);
  AddStaticRow("----------------------------------------", kTextMuted);
  AddActionRow("[BM] Bookmarks",
               [this]() { Show(Kind::kBookmarks); }, kText);
  AddActionRow("[DL] Downloads", [this]() { Show(Kind::kDownloads); }, kText);
  AddActionRow("[HIST] History", [this]() { Show(Kind::kHistory); }, kText);
  AddActionRow("[*] Settings", [this]() { Show(Kind::kSettings); }, kText);
  const bool recording =
      mercury::history::HistoryService::Instance().IsRecording();
  AddActionRow(recording ? "[HIST:ON] Pause History Recording"
                         : "[HIST:PAUSED] Resume History Recording",
               [this]() {
                 auto& service = mercury::history::HistoryService::Instance();
                 if (service.IsRecording()) {
                   service.Pause();
                 } else {
                   service.Resume();
                 }
                 ScheduleRebuild();
               },
               recording ? kPhosphor : kAmber);
}

void OverlayPanelView::BuildBookmarks() {
  TabManager::Tab* tab =
      TabManager::Instance().Find(TabManager::Instance().active_id());
  const bool can_add =
      tab && (tab->url.rfind("https://", 0) == 0 ||
              tab->url.rfind("http://", 0) == 0);
  if (can_add) {
    AddActionRow("[+ ADD CURRENT PAGE]", [this]() { BookmarkActivePage(); },
                 kPhosphor);
  } else {
    AddStaticRow("[+ ADD CURRENT PAGE] (open a web page first)", kTextMuted);
  }

  const auto bookmarks =
      mercury::bookmarks::BookmarksService::Instance().List();
  if (bookmarks.empty()) {
    AddStaticRow("[No bookmarks yet]", kTextMuted);
    return;
  }
  int shown = 0;
  for (const storage::BookmarkRecord& record : bookmarks) {
    if (++shown > 12) {
      break;
    }
    // Row: open button (flexible) + delete button.
    CefRefPtr<CefPanel> row_panel =
        CefPanel::CreatePanel(new ChromeHeightDelegate(22));
    row_panel->SetBackgroundColor(kSurface);
    CefBoxLayoutSettings row_settings;
    row_settings.horizontal = true;
    row_settings.cross_axis_alignment = CEF_AXIS_ALIGNMENT_CENTER;
    CefRefPtr<CefBoxLayout> row_layout = row_panel->SetToBoxLayout(row_settings);

    const std::string text =
        Truncate(record.title.empty() ? record.url : record.title, 40) +
        "  " + Truncate(record.url, 48);
    const std::string url = record.url;
    CefRefPtr<CefLabelButton> open = MakeButton(
        text, 0, [this, url]() { NavigateActive(url); }, text);
    StyleButton(open, kText, kFontUICompact);
    open->SetHorizontalAlignment(CEF_HORIZONTAL_ALIGNMENT_LEFT);
    row_panel->AddChildView(open);
    row_layout->SetFlexForView(open, 1);

    const int64_t id = record.id;
    CefRefPtr<CefLabelButton> remove = MakeButton(
        "[x]", 36,
        [this, id]() {
          mercury::bookmarks::BookmarksService::Instance().Remove(id);
        },
        "Delete bookmark");
    StyleButton(remove, kAmber, kFontUICompact);
    row_panel->AddChildView(remove);

    list_->AddChildView(row_panel);
  }
}

void OverlayPanelView::BuildDownloads() {
  const auto records = mercury::downloads::DownloadService::Instance().List();
  bool any_finished = false;
  for (const auto& record : records) {
    if (record.state != "downloading") {
      any_finished = true;
      break;
    }
  }
  if (any_finished) {
    AddActionRow("[CLEAR FINISHED]",
                 []() {
                   mercury::downloads::DownloadService::Instance()
                       .ClearFinished();
                 },
                 kAmber);
  }
  if (records.empty()) {
    AddStaticRow("[No downloads this session]", kTextMuted);
    return;
  }
  int shown = 0;
  for (const auto& record : records) {
    if (++shown > 12) {
      break;
    }
    std::string text = Truncate(record.filename, 48) + "  [" + record.state;
    if (record.percent >= 0 && record.state == "downloading") {
      text += " " + std::to_string(record.percent) + "%";
    }
    text += "]";
    const cef_color_t color =
        record.state == "complete"
            ? kPhosphor
            : (record.state == "downloading" ? kText : kAmber);
    AddStaticRow(text, color);
  }
}

void OverlayPanelView::BuildHistory() {
  auto& service = mercury::history::HistoryService::Instance();
  AddActionRow("[CLEAR ALL HISTORY]",
               [&service]() { service.ClearAll(); }, kAmber);

  const auto entries = service.Recent(12);
  if (entries.empty()) {
    AddStaticRow("[No history recorded]", kTextMuted);
    return;
  }
  for (const mercury::history::Entry& entry : entries) {
    const std::string text =
        Truncate(entry.title.empty() ? entry.url : entry.title, 40) +
        "  " + Truncate(entry.url, 48);
    const std::string url = entry.url;
    AddActionRow(text, [this, url]() { NavigateActive(url); }, kText);
  }
}

void OverlayPanelView::BuildSettings() {
  auto& privacy = mercury::privacy::PrivacyEngine::Instance();
  auto& performance = mercury::performance::PerformanceManager::Instance();
  auto& history = mercury::history::HistoryService::Instance();

  auto toggle_row = [this](const std::string& label, bool on,
                           std::function<void()> toggle) {
    AddToggleRow(label, on ? "[ON]" : "[OFF]",
                 on ? kPhosphor : kAmber,
                 [this, toggle = std::move(toggle)]() {
                   toggle();
                   ScheduleRebuild();
                 });
  };

  toggle_row("HTTPS-first upgrades", privacy.https_first(),
             [&privacy]() { privacy.SetHttpsFirst(!privacy.https_first()); });
  toggle_row("Block third-party cookies",
             privacy.block_third_party_cookies(), [&privacy]() {
               privacy.SetBlockThirdPartyCookies(
                   !privacy.block_third_party_cookies());
             });
  toggle_row("Fingerprinting mitigation", privacy.fingerprint_mitigation(),
             [&privacy]() {
               privacy.SetFingerprintMitigation(
                   !privacy.fingerprint_mitigation());
             });
  toggle_row("DNS-over-HTTPS (restart)", privacy.doh_enabled(),
             [&privacy]() { privacy.SetDoHEnabled(!privacy.doh_enabled()); });
  toggle_row("Suspend idle tabs", performance.tab_suspension(),
             [&performance]() {
               performance.SetTabSuspension(!performance.tab_suspension());
             });
  auto& tabs = TabManager::Instance();
  toggle_row("Restore tabs on startup", tabs.RestoreSession(),
             [&tabs]() { tabs.SetRestoreSession(!tabs.RestoreSession()); });
  toggle_row("Record history", history.IsRecording(),
             [&history]() {
               if (history.IsRecording()) {
                 history.Pause();
               } else {
                 history.Resume();
               }
             });

  const SearchEngine engine = LoadSearchEngine();
  AddToggleRow("Search engine",
               std::string("[") + SearchEngineName(engine) + " >]",
               kPhosphor, [this, engine]() {
                 SaveSearchEngine(NextSearchEngine(engine));
                 ScheduleRebuild();
               });

  AddStaticRow("Privacy / performance changes apply immediately; "
               "DNS-over-HTTPS and tab restore apply on restart.",
               kTextMuted);
}

}  // namespace ui
}  // namespace mercury
