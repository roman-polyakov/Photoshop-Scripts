# Place Smart Object — Fit v1.8

Запускается через Photoshop **File → Scripts → Browse…**. Сначала выбирается файл, затем режим и тип Smart Object.

Режимы: **Place as is**, **Fit to selection width**, **Fit to selection height**, **Fit to document height** (по умолчанию), **Fit to document width**, **Match selection size and position**. Дополнительно: **Embedded** (по умолчанию) / **Linked**.

Подгонка по текущему выделению использует габаритный прямоугольник без маски. Режим `Match selection` независимо масштабирует стороны и может искажать пропорции. Все вычисления заявлены как DPI-independent, включая дробные значения разрешения.

**Статус:** в Photoshop Beta ранее наблюдались проблемы с неприменённой трансформацией; стабильная работа v1.8 на реальном приложении не подтверждена. При ошибке используйте диагностическое сообщение. Полная английская инструкция: `README_EN.md`.
