# Shared controls

Import Action, Field and RecoveryBoundary from @rescuevision/ui on web or
@rescuevision/ui/native in Expo. Provide translated labels, bounded input
lengths and a real last-success timestamp when a widget has data. Wrap each
widget separately so its recovery action never replaces adjacent controls.

Web inputs, file pickers and selects use LabeledControl to associate each label
and validation hint with its control. The web shell sets document direction and
motion preferences. Native actions use press opacity and preserve system text
scaling. Both platforms show field errors beside their inputs. NativeWind
compiles the merged Tailwind theme through Metro and PostCSS. Keep the root
Lightning CSS pin until the native compiler can process the shared theme
without a deserialization failure. Test a clean export when upgrading it.

## Commands

Command wraps one confirmed write in a TanStack Form with Zod-bounded inputs.
A command without inputs still opens a confirmation step before it sends.
Input stays in place after any failure. Throw Invalid from run() for a
cross-field mismatch found locally: nothing is sent and the named fields are
marked. describe() turns a server failure into a translated message plus
field errors for the given input keys. A second submit while one is in flight
is ignored. Lists refresh through after() only once the server confirms.

Text and password fields float their label on focus or when populated. The label remains the accessible name after blur. File pickers and selects retain an external label so native prompts stay legible.

The web Bearing decoration is hidden from assistive technology and ignores pointer
input. Its parent provides the clipping boundary. Native section headings and
identity panels receive decorative elements from the field shell through PanelScene.

On native, use the quiet variant for housekeeping such as refresh, filters and
mark as read, so it never competes with the task. Put every section heading on a
FieldPanel: text directly on the photograph is not readable.

`streets.ts` builds the street basemap style for both maps from theme colours.

Use the pressed state for choices. Selected and expanded controls use a muted
surface, with the solid brand fill reserved for primary actions. Keyboard focus
uses a separate outline so it stays visible independently of selection.

On web, pass a Lucide component as `icon` to `Action` or `Command` in the
feature that uses it. The translated label stays the accessible name. Use
`compact` for familiar recurring tools, such as refresh and edit. They show
a label on touch screens and a tooltip with keyboard focus. Keep destructive
commands labeled and use `destructive` for the two confirmation steps.
For a list of people, `subject` displays the person beside the action glyph
while the complete action label appears in the confirmation.

Use `Toggle` for a binary setting with a known state. In command forms,
choices with the values `yes` and `no` use a switch only when an initial
answer is supplied. Unanswered choices retain an explicit blank prompt.

## CodeEntry

`CodeEntry` is the six boxes for a one-time code, on web and native. It checks at
the last digit. Pass a translated `label` and a `check` that returns a `CodeAnswer`.
Never add a six-digit `Field` beside it. The states, the rules and what happens after
a wrong code are in docs/FRONTEND.md under "Six-digit codes".
