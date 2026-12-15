# Shared controls

Import Action, Field and RecoveryBoundary from @rescuevision/ui on web or
@rescuevision/ui/native in Expo. Provide translated labels, bounded input
lengths and a real last-success timestamp when a widget has data. Wrap each
widget separately so its recovery action never replaces adjacent controls.

Both implementations use opaque surfaces with no motion. The web shell sets
the document direction. Expo uses system RTL and text scaling. NativeWind
compiles the merged Tailwind theme through Metro and PostCSS. Keep the root
Lightning CSS pin until the native compiler can process the shared theme
without a deserialization failure. Test a clean export when upgrading it.
