# Как назначить Shortcut для Command Palette (Photoshop / macOS)

## Почему пункт в Keyboard Shortcuts неактивен

Это ограничение Photoshop: UXP plugin command entries отображаются в меню Plugins, но Photoshop пока не поддерживает для них пользовательские Shortcut в Edit → Keyboard Shortcuts, а поле `shortcut` в UXP manifest не действует.

## Способ через Actions (рекомендуемый)

**В версии Command Palette v1.1.0 запись plugin menu commands включена.**

1. В **UXP Developer Tool** выгрузите старую версию, затем добавьте `manifest.json` версии 1.1.0 и нажмите **Load**. Старую и новую версии одновременно держать не нужно: Plugin ID не менялся.
2. В Photoshop откройте **Window → Actions**.
3. Нажмите **Create New Action** (`+`) и назовите, например, `Open Command Palette`.
4. В поле **Function Key** выберите сочетание, например **Shift + F10** (или свободное). Это сочетание принадлежит Action, а не пункту Plugins.
5. Нажмите **Record**.
6. В меню **Plugins → Command Palette → Open Command Palette** вызовите плагин.
7. Закройте палитру через **Esc**, а затем нажмите **Stop** в панели Actions.
8. Раскройте записанный Action и убедитесь, что там есть шаг **Plugin Menu Command** / **Open Command Palette**. Если шага нет — Shortcut работать не будет, см. следующий раздел.
9. Проверьте Shortcut из обычного окна Photoshop, вне режима записи.

**macOS:** функциональные клавиши F1–F12 могут управлять громкостью/яркостью. Если Shortcut не срабатывает, нажмите его с клавишей Fn или включите **System Settings → Keyboard → Keyboard Shortcuts → Function Keys → Use F1, F2, etc. keys as standard function keys**.

## Если Action не записал команду

- Убедитесь, что установлен именно `manifest.json` версии **1.1.0**: в его `host.data` должно быть `"enableMenuRecording": true`.
- Перезагрузите плагин в UXP Developer Tool, при необходимости перезапустите Photoshop.
- Проверьте, что запуск из **Plugins → Command Palette → Open Command Palette** по-прежнему работает.
- Альтернатива: во время записи Action через меню панели Actions выберите **Insert Menu Item**, затем команду плагина, если Photoshop позволяет её выбрать.
- Если клавиша не срабатывает сразу после перезапуска Photoshop, сначала один раз запустите Action вручную из панели Actions. Для UXP-экшенов встречались случаи, когда Shortcut начинал работать только после первого взаимодействия с плагином.

## Если нужна именно комбинация Cmd + Shift + P

Photoshop Actions позволяют назначать функциональные клавиши F1–F12 и их сочетания с модификаторами, а не произвольное `Cmd + Shift + P`. При желании можно назначить, например, **Shift + F10** в Action, а затем переназначить `Cmd + Shift + P` на `Shift + F10` в отдельной macOS-утилите (Keyboard Maestro, BetterTouchTool и др.) только для Photoshop. Убедитесь, что исходное сочетание не конфликтует с другими командами.

## Документация

- Adobe: https://developer.adobe.com/photoshop/uxp/2022/guides/uxp_guide/uxp-misc/manifest-v4/photoshop-manifest/#enablemenurecording
- Adobe: https://helpx.adobe.com/photoshop/desktop/automate-tasks/create-record-actions/record-an-action.html
- Adobe: https://developer.adobe.com/photoshop/uxp/guides/uxp_guide/uxp-misc/manifest-v4/
