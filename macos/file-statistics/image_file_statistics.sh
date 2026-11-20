#!/bin/bash

# Image / file statistics for macOS Bash 3.2+.
# Recursively scans the selected directory without modifying source files.
# Reports each file type, its largest file, and unique image pixel dimensions.
# Folder selection mirrors convert_ozon_mvideo.sh.

set -u
set -o pipefail

# Image formats for which we attempt to read pixel dimensions.
# Other file types are still counted and included in maximum-file-size statistics.
# ------------------------------------------------------------
# Select root directory (same workflow as PNG -> JPG converter)
# ------------------------------------------------------------
if [[ $# -gt 0 ]]; then
    ROOT_INPUT="$1"

    if [[ ! -d "$ROOT_INPUT" ]]; then
        echo "Error: folder does not exist: $ROOT_INPUT"
        exit 1
    fi

    ROOT_DIR="$(cd "$ROOT_INPUT" && pwd -P)" || exit 1
else
    while true; do
        echo "Choose the root folder:"
        echo "  1) Current folder: $PWD"
        echo "  2) Enter a folder path"
        echo

        if ! read -r -p "Choose 1 or 2: " folder_choice; then
            echo
            echo "Cancelled."
            exit 1
        fi

        case "$folder_choice" in
            1)
                ROOT_DIR="$(pwd -P)"
                break
                ;;
            2)
                echo
                echo "Enter the folder path or drag the folder into this Terminal window:"
                if ! IFS= read -e ROOT_INPUT; then
                    echo
                    echo "Cancelled."
                    exit 1
                fi

                # Strip a surrounding quote pair if present.
                if [[ "$ROOT_INPUT" == \"*\" ]]; then
                    ROOT_INPUT="${ROOT_INPUT#\"}"
                    ROOT_INPUT="${ROOT_INPUT%\"}"
                elif [[ "$ROOT_INPUT" == \'*\' ]]; then
                    ROOT_INPUT="${ROOT_INPUT#\'}"
                    ROOT_INPUT="${ROOT_INPUT%\'}"
                fi

                if [[ "$ROOT_INPUT" == '~' ]]; then
                    ROOT_INPUT="$HOME"
                elif [[ "$ROOT_INPUT" == '~/'* ]]; then
                    ROOT_INPUT="$HOME/${ROOT_INPUT:2}"
                fi

                if [[ ! -d "$ROOT_INPUT" ]]; then
                    echo
                    echo "Error: folder does not exist: $ROOT_INPUT"
                    echo
                    continue
                fi

                ROOT_DIR="$(cd "$ROOT_INPUT" && pwd -P)" || exit 1
                break
                ;;
            *)
                echo
                echo "Error: enter 1 or 2."
                echo
                ;;
        esac
    done
fi

# macOS provides sips; ImageMagick is also supported and handles more formats.
HAS_MAGICK=false
HAS_SIPS=false
if command -v magick >/dev/null 2>&1; then HAS_MAGICK=true; fi
if command -v sips >/dev/null 2>&1; then HAS_SIPS=true; fi

if [[ "$HAS_MAGICK" == false && "$HAS_SIPS" == false ]]; then
    echo "Warning: neither ImageMagick nor sips is available."
    echo "File counts and maximum sizes will be collected, but pixel dimensions cannot be read."
    echo "For macOS, install ImageMagick with: brew install imagemagick"
    echo
fi

# Bash 3.2 has no associative arrays: parallel indexed arrays work on stock macOS.
TYPE_NAMES=()
TYPE_COUNTS=()
TYPE_MAX_BYTES=()
TYPE_MAX_PATHS=()
TYPE_DIM_COUNTS=()
TYPE_UNREADABLE_IMAGES=()
TYPE_DIM_FILES=()

TOTAL_FILES=0
TOTAL_IMAGE_FILES=0
TOTAL_IMAGE_UNREADABLE=0
GLOBAL_DIM_COUNT=0

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/image-file-stats.XXXXXX")" || {
    echo "Error: failed to create temporary workspace."
    exit 1
}
trap 'rm -rf "$WORK_DIR"' EXIT
GLOBAL_DIM_FILE="$WORK_DIR/all_dimensions.txt"
: > "$GLOBAL_DIM_FILE"

# ------------------------------------------------------------
# Helpers
# ------------------------------------------------------------
get_file_size_bytes() {
    local path="$1" size=""
    # macOS / BSD stat
    size="$(stat -f '%z' "$path" 2>/dev/null)"
    if [[ ! "$size" =~ ^[0-9]+$ ]]; then
        # GNU stat fallback, useful for cross-platform tests.
        size="$(stat -c '%s' "$path" 2>/dev/null)"
    fi
    [[ "$size" =~ ^[0-9]+$ ]] || return 1
    printf '%s' "$size"
}

format_file_size() {
    local bytes="$1" whole frac divisor unit scaled
    if (( bytes >= 1048576 )); then
        divisor=1048576
        unit="MiB"
    else
        divisor=1024
        unit="KiB"
    fi
    scaled=$(( (bytes * 100 + divisor / 2) / divisor ))
    whole=$(( scaled / 100 ))
    frac=$(( scaled % 100 ))
    printf '%d.%02d %s (%s bytes)' "$whole" "$frac" "$unit" "$bytes"
}

is_image_extension() {
    case "$1" in
        png|jpg|jpeg|webp|avif|heic|heif|tif|tiff|bmp|gif|psd|psb|tga|jp2|j2k|jxl|exr|ppm|pgm|pbm|ico)
            return 0 ;;
    esac
    return 1
}

# Logical format names: .jpg and .jpeg are one group; same for .tif/.tiff.
get_file_type() {
    case "$1" in
        jpg|jpeg) printf 'JPEG' ;;
        tif|tiff) printf 'TIFF' ;;
        '') printf '(NO EXTENSION)' ;;
        *) printf '%s' "$1" | LC_ALL=C tr '[:lower:]' '[:upper:]' ;;
    esac
}

get_image_dimensions() {
    local path="$1" size=""
    if [[ "$HAS_MAGICK" == true ]]; then
        # [0] is the first frame/page only for GIF, PSD, TIFF, etc.
        size="$(magick identify -ping -format '%w x %h' "${path}[0]" 2>/dev/null)"
        if [[ "$size" =~ ^[0-9]+\ x\ [0-9]+$ ]]; then
            size="${size// /}"
            printf '%s' "$size"
            return 0
        fi
    fi
    if [[ "$HAS_SIPS" == true ]]; then
        size="$(sips -g pixelWidth -g pixelHeight "$path" 2>/dev/null | awk '
          /pixelWidth:/  {w=$2}
          /pixelHeight:/ {h=$2}
          END {if (w ~ /^[0-9]+$/ && h ~ /^[0-9]+$/) print w "x" h}
        ')"
        if [[ "$size" =~ ^[0-9]+x[0-9]+$ ]]; then
            printf '%s' "$size"
            return 0
        fi
    fi
    return 1
}

# ------------------------------------------------------------
# Scan
# ------------------------------------------------------------
echo "Root folder: $ROOT_DIR"
echo "Scanning files recursively (all folders, including HAIER)..."
echo "Mode: statistics only; files are not changed."
echo

while IFS= read -r -d '' file; do
    filename="${file##*/}"

    # Ignore macOS metadata artifacts (not user documents).
    if [[ "$filename" == '.DS_Store' || "$filename" == '._'* ]]; then
        continue
    fi

    extension=""
    if [[ "$filename" == *.* && "$filename" != .* ]]; then
        extension="${filename##*.}"
    elif [[ "$filename" == .*.* ]]; then
        # Hidden image names such as .preview.png still have an extension.
        extension="${filename##*.}"
    fi
    extension="$(printf '%s' "$extension" | LC_ALL=C tr '[:upper:]' '[:lower:]')"
    type="$(get_file_type "$extension")"

    if ! bytes="$(get_file_size_bytes "$file")"; then
        echo "WARNING: cannot read file size: $file"
        continue
    fi

    # Find or create a type group.
    type_index=-1
    for (( i = 0; i < ${#TYPE_NAMES[@]}; i++ )); do
        if [[ "${TYPE_NAMES[$i]}" == "$type" ]]; then
            type_index=$i
            break
        fi
    done
    if (( type_index < 0 )); then
        type_index=${#TYPE_NAMES[@]}
        TYPE_NAMES[$type_index]="$type"
        TYPE_COUNTS[$type_index]=0
        TYPE_MAX_BYTES[$type_index]=0
        TYPE_MAX_PATHS[$type_index]=""
        TYPE_DIM_COUNTS[$type_index]=0
        TYPE_UNREADABLE_IMAGES[$type_index]=0
        TYPE_DIM_FILES[$type_index]="$WORK_DIR/dimensions_${type_index}.txt"
        : > "${TYPE_DIM_FILES[$type_index]}"
    fi

    TOTAL_FILES=$((TOTAL_FILES + 1))
    TYPE_COUNTS[$type_index]=$(( ${TYPE_COUNTS[$type_index]} + 1 ))

    if (( ${TYPE_COUNTS[$type_index]} == 1 || bytes > ${TYPE_MAX_BYTES[$type_index]} )); then
        TYPE_MAX_BYTES[$type_index]="$bytes"
        TYPE_MAX_PATHS[$type_index]="$file"
    fi

    dimensions=""
    if is_image_extension "$extension"; then
        TOTAL_IMAGE_FILES=$((TOTAL_IMAGE_FILES + 1))
        if dimensions="$(get_image_dimensions "$file")"; then
            if ! grep -Fqx "$dimensions" "${TYPE_DIM_FILES[$type_index]}"; then
                printf '%s\n' "$dimensions" >> "${TYPE_DIM_FILES[$type_index]}"
                TYPE_DIM_COUNTS[$type_index]=$(( ${TYPE_DIM_COUNTS[$type_index]} + 1 ))
            fi
            if ! grep -Fqx "$dimensions" "$GLOBAL_DIM_FILE"; then
                printf '%s\n' "$dimensions" >> "$GLOBAL_DIM_FILE"
                GLOBAL_DIM_COUNT=$((GLOBAL_DIM_COUNT + 1))
            fi
        else
            TYPE_UNREADABLE_IMAGES[$type_index]=$(( ${TYPE_UNREADABLE_IMAGES[$type_index]} + 1 ))
            TOTAL_IMAGE_UNREADABLE=$((TOTAL_IMAGE_UNREADABLE + 1))
        fi
    fi

    echo "[$TOTAL_FILES] $file"
    if [[ -n "$dimensions" ]]; then
        echo "  Format: $type | Dimensions: $dimensions px | Size: $(format_file_size "$bytes")"
    else
        echo "  Format: $type | Dimensions: not available | Size: $(format_file_size "$bytes")"
    fi
    echo "  Largest $type so far: $(format_file_size "${TYPE_MAX_BYTES[$type_index]}")"
    echo "  Unique dimensions for $type so far: ${TYPE_DIM_COUNTS[$type_index]}"
    echo
done < <(find "$ROOT_DIR" -type f -print0)

# ------------------------------------------------------------
# Final report
# ------------------------------------------------------------
echo "============================================================"
echo "FILE STATISTICS — FINAL REPORT"
echo "============================================================"
echo "Root folder: $ROOT_DIR"
echo "Files scanned: $TOTAL_FILES"
echo "File types found: ${#TYPE_NAMES[@]}"
echo "Recognized image files: $TOTAL_IMAGE_FILES"
echo "Images without readable dimensions: $TOTAL_IMAGE_UNREADABLE"
echo "Unique image dimensions overall: $GLOBAL_DIM_COUNT"
echo

if (( TOTAL_FILES == 0 )); then
    echo "No files were found."
    exit 0
fi

for (( i = 0; i < ${#TYPE_NAMES[@]}; i++ )); do
    echo "------------------------------------------------------------"
    echo "FILE TYPE: ${TYPE_NAMES[$i]}"
    echo "Files: ${TYPE_COUNTS[$i]}"
    echo "Largest file: $(format_file_size "${TYPE_MAX_BYTES[$i]}")"
    echo "Largest file path: ${TYPE_MAX_PATHS[$i]}"
    echo "Unique image dimensions: ${TYPE_DIM_COUNTS[$i]}"
    if (( ${TYPE_UNREADABLE_IMAGES[$i]} > 0 )); then
        echo "Images with unreadable dimensions: ${TYPE_UNREADABLE_IMAGES[$i]}"
    fi

    if (( ${TYPE_DIM_COUNTS[$i]} > 0 )); then
        LC_ALL=C sort -t x -k1,1n -k2,2n -u "${TYPE_DIM_FILES[$i]}" | while IFS= read -r dimension; do
            echo "  ${dimension} px"
        done
    else
        echo "  (No readable pixel dimensions for this file type)"
    fi
    echo
done

echo "------------------------------------------------------------"
echo "ALL UNIQUE IMAGE DIMENSIONS (${GLOBAL_DIM_COUNT}):"
if (( GLOBAL_DIM_COUNT > 0 )); then
    LC_ALL=C sort -t x -k1,1n -k2,2n -u "$GLOBAL_DIM_FILE" | while IFS= read -r dimension; do
        echo "  ${dimension} px"
    done
else
    echo "  (None)"
fi

echo
echo "Finished. Source files have not been changed."
exit 0
