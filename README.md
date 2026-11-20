# Photoshop Scripts & Utilities

Коллекция Photoshop-скриптов, UXP-плагина и macOS-утилит из рабочих проектов. Публичный исходный код: каждую программу можно открыть и изменить.

> **Статус:** рабочая коллекция и экспериментальные инструменты. Часть скриптов прошла только синтаксические / модельные проверки и **не подтверждена в реальном Photoshop Beta**. Перед массовой обработкой сделайте резервную копию PSD и данных.

## Photoshop

В каталогах представлен только последний доступный исходник каждого скрипта. Если инструмент не прошёл тестирование в реальном Photoshop Beta, это указано в документации.

| Инструмент | Версия | Что делает | Запуск |
|---|---|---|---|
| [Place Smart Object — Fit](photoshop/place-smart-object-fit/) | v1.8 | Размещение Embedded/Linked Smart Object: как есть, по ширине/высоте документа или выделения, либо точная подгонка к выделению | `.jsx` |
| [Smart Object → 100% Document Scale](photoshop/smart-object-document-100/) | v1.1 | Масштабирует документ так, чтобы меньший X/Y масштаб выбранного Smart Object стал ≈100%; выбор ресемплинга | `.jsx` |
| [Path Intersections](photoshop/path-intersections/) | v2.0 | Строит пути с пересечениями соседних прямых или всех пар прямых, без изменения DPI | два `.jsx` |
| [Sticker Layer Splitter](photoshop/sticker-layer-splitter/) | v1.2 | Разделяет изолированные объекты одного прозрачного растрового слоя на отдельные слои | `.psjs` |
| [Command Palette](photoshop/uxp-command-palette/) | v1.1.2 | Поиск и запуск команд верхнего меню Photoshop, панелей и Actions | UXP-плагин |
| [Round Selected Corners](photoshop/round-selected-corners/) | latest available `Roundi_04` | Скругляет выбранные узлы векторных путей, регулируемый радиус и предпросмотр | `.jsx` |
| [Place in Four-Point Path](photoshop/place-in-four-point-path/) | latest available `Placi_00` | Вписывает слой/файл в четырёхугольную перспективу из векторного пути | `.jsx` |
| [Extend Path Lines](photoshop/extend-path-lines/) | latest available `Perspi_02` | Продлевает выбранные прямые пути, создаёт линии и пересечение | `.jsx` |
| [Selection Aspect Ratio](photoshop/selection-aspect-ratio/) | latest available `Selecti_00` | Расширяет выделение до допустимого соотношения сторон и чётных размеров | `.jsx` |
| [Quick Export PNG](photoshop/quick-export-png/) | latest available | Экспортирует все открытые документы Photoshop в PNG | `.jsx` |

### Установка Photoshop-скриптов

1. Скачайте нужный `.jsx` или `.psjs` из соответствующей папки.
2. Откройте документ в Photoshop и, если требуется, выберите нужный слой или путь.
3. В меню Photoshop запустите **File → Scripts → Browse…** и выберите файл скрипта.
4. Дополнительные параметры и ограничения перечислены в `README` рядом с каждым скриптом.

**UXP Command Palette:** используйте **UXP Developer Tool → Add Plugin**, указав `photoshop/uxp-command-palette/manifest.json`, затем нажмите **Load**. Для установки `.ccx` потребуется **Package** в UXP Developer Tool и совместимый установщик Creative Cloud. Если на компьютере установлен только Photoshop Beta, установщик может отвечать `-411`; загрузка через UXP Developer Tool остаётся отдельным способом тестирования.

## macOS utilities

| Инструмент | Назначение | Зависимости |
|---|---|---|
| [PNG → JPG](macos/png-to-jpg/) | Рекурсивная конвертация PNG в JPEG до 900 KiB, замена существующего одноимённого JPEG, исключение папок `HAIER`, статистика | ImageMagick |
| [File Statistics](macos/file-statistics/) | Количество и максимальный вес по типам файлов, уникальные разрешения в пикселях | ImageMagick для части форматов |
| [Add Covers Recursive](macos/add-video-covers/) | Добавляет обложку к MOV/MP4 | ExifTool |
| [Combine Video & Audio](macos/combine-video-audio/) | Организует исходники и создаёт комбинации видео с аудио | FFmpeg / FFprobe |

### Запуск macOS-утилит

```bash
# For example, from the repository root:
bash macos/png-to-jpg/convert_ozon_mvideo.sh "/path/to/images"
bash macos/file-statistics/image_file_statistics.sh "/path/to/images"
```

При отсутствии необходимой программы установите её через Homebrew, например `brew install imagemagick ffmpeg exiftool`. Команды `.command` можно запускать через `bash` либо открыть двойным щелчком после `chmod +x`.

## Осторожно: изменение данных

- `png-to-jpg` **удаляет PNG** после проверки JPEG и заменяет существующий JPEG. Сначала протестируйте на копии папки.
- `combine-video-audio` **перемещает** исходные медиафайлы в папки `Video/` и `Audio/`.
- `add-video-covers` меняет метаданные MOV/MP4 без резервных копий.
- `smart-object-document-100` меняет размеры **всего** PSD-документа, а не только выбранного слоя.
- `round-selected-corners` временно переключает DPI на 72 при работе и затем восстанавливает его — рекомендуется тестировать на копии PSD.
- `place-smart-object-fit` содержит известные отчёты об ошибках трансформации в Photoshop Beta. Его версия v1.8 ещё не подтверждена успешным реальным тестом.

## Состояние проверки

Большинство версий было проверено на синтаксис и/или с помощью программных моделей Adobe API. Это **не является подтверждением реального запуска** в любой конкретной версии Photoshop. Вопросы совместимости и сообщения об ошибках стоит фиксировать в Issues.

## Что не включено

В репозитории включены только последние доступные исходники по каждому инструменту. Неполные либо отсутствующие исходники не заменяются заглушками.

## Версии

В репозитории хранится **только последняя доступная версия каждого инструмента**, без старых релизов и архивных копий. Новые исправления заменяют файлы текущей версии; история изменений сохраняется в Git.

## Лицензия

Отдельная лицензия не указана. Публичная видимость репозитория сама по себе **не означает выдачу открытой лицензии** на копирование и распространение. При необходимости добавьте выбранную лицензию позже.
