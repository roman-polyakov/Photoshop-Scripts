# Command Palette (UXP)

Run from **UXP Developer Tool → Add Plugin** and select this folder's `manifest.json`. Use **Load** to test in Photoshop. The UXP Developer Tool **Package** function creates an installable `.ccx`; renaming a ZIP file to CCX is not supported.

Supported: search Photoshop top-level menu commands (including nested menu entries), Window panels and available Actions. Not every menu within a panel can be automatically discovered. Old `.jsx` commands may fail if invoked through UXP; use Photoshop **File → Scripts → Browse…** for these if necessary.

**Photoshop Beta limitation:** Adobe's CCX installer may fail with `-411` if only a Beta build is installed. Running the source through UXP Developer Tool is a separate development/test workflow.

See `README_RU.md` and `SHORTCUT_RU.md` for full descriptions and the Actions-based keyboard shortcut workaround.
