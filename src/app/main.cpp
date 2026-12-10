// MERCURY — Browser foundation
// Windows entry point. Every Chromium process shares this executable.

// CEF's sandbox build defaults to the bootstrap DLL entry point. MERCURY is
// built as a standalone executable, so use our own wWinMain instead.
#ifdef CEF_USE_BOOTSTRAP
#undef CEF_USE_BOOTSTRAP
#endif

#include <windows.h>

#include "include/cef_command_line.h"
#include "include/cef_sandbox_win.h"
#include "include/cef_version_info.h"
#include "src/app/mercury_app.h"

namespace {

int RunMain(HINSTANCE h_instance, void* sandbox_info) {
  CefMainArgs main_args(h_instance);

  // The app is shared with sub-processes so the render process can install
  // fingerprinting mitigations (OnContextCreated).
  CefRefPtr<MercuryApp> app(new MercuryApp());

  // Sub-processes (renderer, GPU, utility) exit here before browser init.
  int exit_code = CefExecuteProcess(main_args, app.get(), sandbox_info);
  if (exit_code >= 0) {
    return exit_code;
  }

  CefSettings settings;
  if (!sandbox_info) {
    settings.no_sandbox = true;
  }

  if (!CefInitialize(main_args, settings, app.get(), sandbox_info)) {
    return CefGetExitCode();
  }

  CefRunMessageLoop();
  CefShutdown();
  return 0;
}

}  // namespace

#if defined(CEF_USE_BOOTSTRAP)

// Entry point called by bootstrap.exe when built as a DLL.
CEF_BOOTSTRAP_EXPORT int RunWinMain(HINSTANCE h_instance,
                                    LPTSTR /*lp_cmd_line*/,
                                    int /*n_cmd_show*/,
                                    void* sandbox_info,
                                    cef_version_info_t* /*version_info*/) {
  return RunMain(h_instance, sandbox_info);
}

#else  // !CEF_USE_BOOTSTRAP

int APIENTRY wWinMain(HINSTANCE h_instance,
                      HINSTANCE /*h_prev_instance*/,
                      LPTSTR /*lp_cmd_line*/,
                      int /*n_cmd_show*/) {
  void* sandbox_info = nullptr;

#if defined(CEF_USE_SANDBOX)
  // Manage the sandbox information object for the lifetime of the process.
  CefScopedSandboxInfo scoped_sandbox;
  sandbox_info = scoped_sandbox.sandbox_info();
#endif

  return RunMain(h_instance, sandbox_info);
}

#endif  // CEF_USE_BOOTSTRAP
