/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// MERCURY history policy (prototype).
//
// Decides whether a visit must be kept out of the Places history database.
// This is the single choke point consulted by History::VisitURI, which both
// the content-process IPC path (BrowserParent::RecvVisitURI) and the
// parent-process docshell path go through.
//
// Controls (all pref-based for the prototype):
//   mercury.history.tab_paused    (bool)    per-tab pause
//   mercury.history.paused_sites  (string)  comma-separated site hosts
//   mercury.history.pause_all     (bool)    global pause
//
// Precedence: tab pause > site pause > global pause > record.
// Private browsing is handled by the callers (they never reach Places).
//
// Nothing here touches cookies, logins, or site storage.

#ifndef mozilla_places_MercuryHistoryPolicy_h
#define mozilla_places_MercuryHistoryPolicy_h

#include "mozilla/Preferences.h"
#include "nsCharSeparatedTokenizer.h"
#include "nsIURI.h"
#include "nsString.h"

namespace mozilla {
namespace places {

inline bool IsMercuryTabPaused() {
  return Preferences::GetBool("mercury.history.tab_paused", false);
}

inline bool IsMercuryGlobalPaused() {
  return Preferences::GetBool("mercury.history.pause_all", false);
}

inline bool IsMercurySitePaused(nsIURI* aURI) {
  if (!aURI) {
    return false;
  }
  nsAutoCString host;
  if (NS_FAILED(aURI->GetHost(host)) || host.IsEmpty()) {
    return false;
  }
  nsAutoCString list;
  if (NS_FAILED(Preferences::GetCString("mercury.history.paused_sites",
                                       list))) {
    return false;
  }
  nsCCharSeparatedTokenizer tokens(list, ',');
  while (tokens.hasMoreTokens()) {
    nsAutoCString item;
    item.Assign(tokens.nextToken());
    item.Trim(" \t");
    if (item.Equals(host, nsCaseInsensitiveCStringComparator)) {
      return true;
    }
  }
  return false;
}

// True when the visit to aURI must NOT be recorded.
inline bool MercuryHistoryShouldExcludeURI(nsIURI* aURI) {
  return IsMercuryTabPaused() || IsMercurySitePaused(aURI) ||
         IsMercuryGlobalPaused();
}

}  // namespace places
}  // namespace mozilla

#endif  // mozilla_places_MercuryHistoryPolicy_h
