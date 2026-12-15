// MERCURY — Retro-computing design tokens (Milestone 3).
#ifndef MERCURY_UI_THEME_H_
#define MERCURY_UI_THEME_H_

#include <functional>
#include <string>

#include "include/cef_base.h"
#include "include/views/cef_button.h"
#include "include/views/cef_panel.h"
#include "include/views/cef_panel_delegate.h"
#include "include/views/cef_box_layout.h"
#include "include/views/cef_label_button.h"
#include "include/views/cef_view_delegate.h"

namespace mercury {
namespace ui {

// Color tokens (ARGB).
extern const cef_color_t kBackground;
extern const cef_color_t kSurface;
extern const cef_color_t kSurfaceRaised;
extern const cef_color_t kBorder;
extern const cef_color_t kText;
extern const cef_color_t kTextMuted;
extern const cef_color_t kPhosphor;
extern const cef_color_t kPhosphorMuted;
extern const cef_color_t kAmber;
extern const cef_color_t kDanger;
extern const cef_color_t kSelection;

// Font tokens (CEF font-list format).
extern const char* const kFontUI;
extern const char* const kFontUICompact;
extern const char* const kFontAddress;
extern const char* const kFontBrand;

// Geometry tokens (DIP).
constexpr int kSpaceXS = 2;
constexpr int kSpaceS = 4;
constexpr int kSpaceM = 8;
constexpr int kSpaceL = 12;
constexpr int kBorderPx = 1;
constexpr int kTabHeight = 30;
constexpr int kToolbarHeight = 40;
constexpr int kStatusHeight = 22;
constexpr int kButtonWidth = 26;
constexpr int kAddressMinWidth = 240;
constexpr int kOverlayHeight = 340;
constexpr int kTabMinWidth = 96;

// Button delegate: invokes a callback on press. A null callback creates a
// static, non-interactive label (Views requires a delegate for LabelButton).
class MercuryButtonDelegate : public CefButtonDelegate {
 public:
  using Callback = std::function<void()>;
  explicit MercuryButtonDelegate(Callback callback)
      : callback_(std::move(callback)) {}

  void OnButtonPressed(CefRefPtr<CefButton> /*button*/) override {
    if (callback_) {
      callback_();
    }
  }

 private:
  Callback callback_;
  IMPLEMENT_REFCOUNTING(MercuryButtonDelegate);
};

// Fixed-size delegate for chrome panels.
class ChromeHeightDelegate : public CefPanelDelegate {
 public:
  explicit ChromeHeightDelegate(int height) : height_(height) {}

  CefSize GetPreferredSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(800, height_);
  }
  CefSize GetMinimumSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(0, height_);
  }

 private:
  const int height_;
  IMPLEMENT_REFCOUNTING(ChromeHeightDelegate);
};

// Fixed-width, fixed-height delegate for the address panel.
class FixedSizeDelegate : public CefPanelDelegate {
 public:
  FixedSizeDelegate(int width, int height) : width_(width), height_(height) {}

  CefSize GetPreferredSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(width_, height_);
  }
  CefSize GetMinimumSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(width_, height_);
  }
  CefSize GetMaximumSize(CefRefPtr<CefView> /*view*/) override {
    return CefSize(width_, height_);
  }

 private:
  const int width_;
  const int height_;
  IMPLEMENT_REFCOUNTING(FixedSizeDelegate);
};

// Create a styled compact ASCII button / label.
CefRefPtr<CefLabelButton> MakeButton(const std::string& text,
                                     int width,
                                     MercuryButtonDelegate::Callback callback,
                                     const std::string& accessible_name);

// Create a 1px-bordered panel containing an inner panel of |fill| color.
CefRefPtr<CefPanel> MakeBorderedPanel(cef_color_t border, cef_color_t fill);

// Apply the standard button token colors and font.
void StyleButton(CefRefPtr<CefLabelButton> button,
                 cef_color_t text_color,
                 const char* font_list);

// Apply button text colors/font on a custom background (for controls embedded
// in a pill or panel that is not kSurface, e.g. tab pills).
void StyleButtonOn(CefRefPtr<CefLabelButton> button,
                   cef_color_t text_color,
                   const char* font_list,
                   cef_color_t background_color);

}  // namespace ui
}  // namespace mercury

#endif  // MERCURY_UI_THEME_H_
