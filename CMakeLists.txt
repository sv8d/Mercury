cmake_minimum_required(VERSION 3.25)

if(POLICY CMP0219)
  cmake_policy(SET CMP0219 NEW)
endif()

project(Mercury VERSION 0.1.0 LANGUAGES C CXX)

if(NOT DEFINED CEF_ROOT OR "${CEF_ROOT}" STREQUAL "")
  message(FATAL_ERROR
    "CEF_ROOT must point at the CEF binary distribution root, e.g. "
    "X:/cef/cef_binary_150.0.25+g326fdac+chromium-150.0.7871.290_windows64")
endif()

# Load CEF configuration and macros from the binary distribution.
set(CMAKE_MODULE_PATH ${CMAKE_MODULE_PATH} "${CEF_ROOT}/cmake")
find_package(CEF REQUIRED)

set(MERCURY_SOURCES
  src/app/main.cpp
  src/app/mercury_app.h
  src/app/mercury_app.cc
  src/app/mercury_client.h
  src/app/mercury_client.cc
  src/app/home_page.h
  src/app/home_page.cc
  src/bookmarks/bookmarks_service.h
  src/bookmarks/bookmarks_service.cc
  src/downloads/download_service.h
  src/downloads/download_service.cc
  src/adblock/adblock_service.h
  src/adblock/adblock_service.cc
  src/history/history_rules.h
  src/history/history_rules.cc
  src/history/history_service.h
  src/history/history_service.cc
  src/privacy/privacy_engine.h
  src/privacy/privacy_engine.cc
  src/performance/performance_manager.h
  src/performance/performance_manager.cc
  src/tabs/tab_manager.h
  src/tabs/tab_manager.cc
  src/ui/theme.h
  src/ui/theme.cc
  src/ui/chrome_view.h
  src/ui/chrome_view.cc
  src/ui/tab_strip_view.h
  src/ui/tab_strip_view.cc
  src/ui/toolbar_view.h
  src/ui/toolbar_view.cc
  src/ui/overlay_panel_view.h
  src/ui/overlay_panel_view.cc
  src/ui/search_engine.h
  src/ui/search_engine.cc
  src/ui/status_view.h
  src/ui/status_view.cc
  src/storage/database.h
  src/storage/database.cc
  third_party/sqlite/sqlite3.c
  )

# Logical import target for libcef, then build the C++ wrapper from source.
ADD_LOGICAL_TARGET("libcef_lib" "${CEF_LIB_DEBUG}" "${CEF_LIB_RELEASE}")
SET_CEF_TARGET_OUT_DIR()
add_subdirectory("${CEF_LIBCEF_DLL_WRAPPER_PATH}" libcef_dll_wrapper)

add_executable(mercury WIN32 ${MERCURY_SOURCES})
SET_EXECUTABLE_TARGET_PROPERTIES(mercury)
target_include_directories(mercury PRIVATE
  "${CMAKE_CURRENT_SOURCE_DIR}"
  "${CMAKE_CURRENT_SOURCE_DIR}/third_party/sqlite")
ADD_WINDOWS_MANIFEST("${CMAKE_CURRENT_SOURCE_DIR}/resources/win" "mercury" "exe")

add_dependencies(mercury libcef_dll_wrapper)
target_link_libraries(mercury libcef_lib libcef_dll_wrapper ${CEF_STANDARD_LIBS} shell32)

# Ship the Chromium runtime binaries and resources next to mercury.exe.
COPY_FILES("mercury" "${CEF_BINARY_FILES}" "${CEF_BINARY_DIR}" "${CEF_TARGET_OUT_DIR}")
COPY_FILES("mercury" "${CEF_RESOURCE_FILES}" "${CEF_RESOURCE_DIR}" "${CEF_TARGET_OUT_DIR}")
COPY_FILES("mercury" "filters.txt;custom_filters.txt;site_exceptions.txt;malicious.txt;privacy.txt;permissions.txt;performance.txt" "${CMAKE_CURRENT_SOURCE_DIR}/config" "${CEF_TARGET_OUT_DIR}")

# Sandbox support requires the LPAC ACL on the output directory.
if(USE_SANDBOX)
  SET_LPAC_ACLS("mercury")
endif()

message(STATUS "MERCURY configured against ${CEF_VERSION} (CEF_ROOT=${CEF_ROOT})")
