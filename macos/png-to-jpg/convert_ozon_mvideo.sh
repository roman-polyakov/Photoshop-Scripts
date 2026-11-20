#!/bin/bash

# Convert PNG files to JPEG files up to 900 KB, excluding HAIER folders.
# The source PNG is removed only after successful conversion and verification.
# If a JPEG with the same base name already exists (.jpg or .jpeg), replace it
# only after a new JPEG has passed all checks.
# Show cumulative maximum JPEG size and all unique output dimensions while
# processing, and repeat both in the final report.
# Compatible with the default macOS Bash 3.2 (no associative arrays).

set -u
set -o pipefail

MAX_SIZE_KB=900
MAX_SIZE_BYTES=$((MAX_SIZE_KB * 1024))

# Use the first argument as the root folder when supplied.
# Otherwise, ask whether to use the current folder or enter another path.
if [[ $# -gt 0 ]]; then
    ROOT_INPUT="$1"

    if [[ ! -d "$ROOT_INPUT" ]]; then
        echo "Error: folder does not exist: $ROOT_INPUT"
        exit 1
    fi

    ROOT_DIR="$(cd "$ROOT_INPUT" && pwd -P)"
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

                # Remove matching quotes that Terminal may add around a path.
                if [[ "$ROOT_INPUT" == \"*\" ]]; then
                    ROOT_INPUT="${ROOT_INPUT#\"}"
                    ROOT_INPUT="${ROOT_INPUT%\"}"
                elif [[ "$ROOT_INPUT" == \'*\' ]]; then
                    ROOT_INPUT="${ROOT_INPUT#\'}"
                    ROOT_INPUT="${ROOT_INPUT%\'}"
                fi

                # Expand a leading tilde without using eval.
                if [[ "$ROOT_INPUT" == "~" ]]; then
                    ROOT_INPUT="$HOME"
                elif [[ "$ROOT_INPUT" == "~/"* ]]; then
                    ROOT_INPUT="$HOME/${ROOT_INPUT:2}"
                fi

                if [[ ! -d "$ROOT_INPUT" ]]; then
                    echo
                    echo "Error: folder does not exist: $ROOT_INPUT"
                    echo
                    continue
                fi

                ROOT_DIR="$(cd "$ROOT_INPUT" && pwd -P)"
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

if ! command -v magick >/dev/null 2>&1; then
    echo "Error: ImageMagick is not installed or the 'magick' command is unavailable."
    echo "Install it with: brew install imagemagick"
    exit 1
fi

FOUND=0
CONVERTED=0
SKIPPED=0
FAILED=0
REPLACED=0

# Metrics count JPEGs actually created by this run. Even if the source PNG
# cannot be removed, a successfully saved JPEG is included in these metrics.
JPEG_OUTPUTS=0
MAX_JPEG_BYTES=0
MAX_JPEG_FILE=""
# Newline-separated dimensions are safe here: each entry is strictly WxH.
# Avoid empty Bash arrays together with `set -u` on macOS Bash 3.2.
UNIQUE_DIMENSIONS_LIST=""
UNIQUE_DIMENSIONS_COUNT=0

# Add a WxH label only once, keeping the order encountered.
add_unique_dimension() {
    local new_size="$1"

    if [[ $'\n'"$UNIQUE_DIMENSIONS_LIST"$'\n' == *$'\n'"$new_size"$'\n'* ]]; then
        return
    fi

    if [[ -z "$UNIQUE_DIMENSIONS_LIST" ]]; then
        UNIQUE_DIMENSIONS_LIST="$new_size"
    else
        UNIQUE_DIMENSIONS_LIST+=$'\n'"$new_size"
    fi

    UNIQUE_DIMENSIONS_COUNT=$((UNIQUE_DIMENSIONS_COUNT + 1))
}

# Display the running statistics after each processed PNG (including skips
# and errors), not only when all conversions are finished.
print_live_statistics() {
    local report_mode="${1:-live}"
    local hundredths
    local integer_kb
    local fractional_kb
    local dimension
    local prefix="  "
    local largest_label="Largest JPEG so far"
    local dimensions_label="Unique image dimensions so far"

    if [[ "$report_mode" == "final" ]]; then
        prefix=""
        largest_label="Largest JPEG"
        dimensions_label="Unique image dimensions"
    else
        echo "  Progress: found=$FOUND, converted=$CONVERTED, skipped=$SKIPPED, errors=$FAILED"
    fi

    if (( JPEG_OUTPUTS > 0 )); then
        # Use integer arithmetic, avoiding floating point / locale issues.
        hundredths=$(( (MAX_JPEG_BYTES * 100 + 512) / 1024 ))
        integer_kb=$(( hundredths / 100 ))
        fractional_kb=$(( hundredths % 100 ))
        printf '%s%s: %d.%02d KB (%d bytes)\n' \
            "$prefix" "$largest_label" "$integer_kb" "$fractional_kb" "$MAX_JPEG_BYTES"
        printf '%sLargest JPEG file: %s\n' "$prefix" "$MAX_JPEG_FILE"
    else
        printf '%s%s: none\n' "$prefix" "$largest_label"
    fi

    printf '%s%s (%d):\n' "$prefix" "$dimensions_label" "$UNIQUE_DIMENSIONS_COUNT"
    if (( UNIQUE_DIMENSIONS_COUNT == 0 )); then
        echo "    none"
    else
        while IFS= read -r dimension; do
            printf '    %s px\n' "$dimension"
        done <<< "$UNIQUE_DIMENSIONS_LIST"
    fi
    echo
}

echo "Root folder: $ROOT_DIR"
echo "Looking for PNG files outside folders named HAIER..."
echo

while IFS= read -r -d '' png_file; do
    FOUND=$((FOUND + 1))

    echo "Processing: $png_file"

    file_without_extension="${png_file%.*}"

    # Match an existing JPEG with exactly the same basename, including
    # .jpg, .jpeg and case variants. On macOS Bash 3.2, avoid associative
    # arrays and lowercase parameter expansion.
    #
    # Prefer an existing .jpg over .jpeg if both exist. Do not remove
    # the additional JPEG: it may be a different original user file.
    jpg_file="${file_without_extension}.jpg"
    existing_jpg=""
    existing_jpeg=""
    existing_jpeg_count=0

    for candidate in "${file_without_extension}".*; do
        [[ -e "$candidate" || -L "$candidate" ]] || continue
        [[ "${candidate%.*}" == "$file_without_extension" ]] || continue

        candidate_extension="${candidate##*.}"
        candidate_extension="$(printf '%s' "$candidate_extension" | tr '[:upper:]' '[:lower:]')"

        case "$candidate_extension" in
            jpg)
                existing_jpeg_count=$((existing_jpeg_count + 1))
                [[ -z "$existing_jpg" ]] && existing_jpg="$candidate"
                ;;
            jpeg)
                existing_jpeg_count=$((existing_jpeg_count + 1))
                [[ -z "$existing_jpeg" ]] && existing_jpeg="$candidate"
                ;;
        esac
    done

    replacing_existing=0
    if [[ -n "$existing_jpg" ]]; then
        jpg_file="$existing_jpg"
        replacing_existing=1
    elif [[ -n "$existing_jpeg" ]]; then
        jpg_file="$existing_jpeg"
        replacing_existing=1
    fi

    if (( existing_jpeg_count > 1 )); then
        echo "WARNING: several JPEGs share this basename; replacing only: $jpg_file"
    fi

    # Never treat a directory as the output JPEG, or replace a symlink.
    if [[ -d "$jpg_file" || -L "$jpg_file" ]]; then
        echo "ERROR: destination is a directory or symbolic link: $jpg_file"
        FAILED=$((FAILED + 1))
        print_live_statistics
        continue
    fi

    if (( replacing_existing )); then
        echo "REPLACE: existing JPEG will be updated after validation: $jpg_file"
    fi

    # Same directory as the final JPEG; the final rename is atomic on the
    # same filesystem and the previous JPEG is left intact on conversion errors.
    # The temporary filename ends in .jpg so ImageMagick selects JPEG output.
    temp_jpg="${jpg_file}.tmp.$$.jpg"

    # White replaces PNG transparency because JPEG has no alpha channel.
    if ! magick "$png_file" \
        -auto-orient \
        -background white \
        -alpha remove \
        -alpha off \
        -strip \
        -sampling-factor 4:2:0 \
        -quality 95 \
        -define "jpeg:extent=${MAX_SIZE_KB}KB" \
        "$temp_jpg"; then
        echo "ERROR: conversion failed: $png_file"
        [[ -e "$temp_jpg" ]] && rm -f "$temp_jpg"
        FAILED=$((FAILED + 1))
        print_live_statistics
        continue
    fi

    if [[ ! -s "$temp_jpg" ]]; then
        echo "ERROR: output file is empty or missing: $png_file"
        [[ -e "$temp_jpg" ]] && rm -f "$temp_jpg"
        FAILED=$((FAILED + 1))
        print_live_statistics
        continue
    fi

    output_size="$(stat -f '%z' "$temp_jpg" 2>/dev/null)"

    if [[ ! "$output_size" =~ ^[0-9]+$ ]]; then
        echo "ERROR: could not determine JPG size: $png_file"
        rm -f "$temp_jpg"
        FAILED=$((FAILED + 1))
        print_live_statistics
        continue
    fi

    if (( output_size > MAX_SIZE_BYTES )); then
        echo "ERROR: JPG exceeds ${MAX_SIZE_KB} KB; PNG was kept: $png_file"
        rm -f "$temp_jpg"
        FAILED=$((FAILED + 1))
        print_live_statistics
        continue
    fi

    # Read the actual JPEG dimensions after -auto-orient, so portrait
    # rotation is reflected in the reported width and height.
    jpeg_geometry="$(magick identify -ping -format '%w %h' "$temp_jpg" 2>/dev/null)"
    jpeg_width=""
    jpeg_height=""
    read -r jpeg_width jpeg_height <<< "$jpeg_geometry"

    if [[ ! "$jpeg_width" =~ ^[0-9]+$ || ! "$jpeg_height" =~ ^[0-9]+$ ]] ||
       (( jpeg_width == 0 || jpeg_height == 0 )); then
        echo "ERROR: could not determine output JPEG dimensions: $png_file"
        rm -f "$temp_jpg"
        FAILED=$((FAILED + 1))
        print_live_statistics
        continue
    fi

    # On the same filesystem, mv -f replaces the old JPEG in a single
    # rename operation. The PNG is still preserved until this succeeds.
    if ! mv -f "$temp_jpg" "$jpg_file"; then
        echo "ERROR: could not save or replace JPEG: $jpg_file"
        [[ -e "$temp_jpg" ]] && rm -f "$temp_jpg"
        FAILED=$((FAILED + 1))
        print_live_statistics
        continue
    fi

    if (( replacing_existing )); then
        REPLACED=$((REPLACED + 1))
    fi

    # Update metrics only after the final JPEG has been saved successfully.
    JPEG_OUTPUTS=$((JPEG_OUTPUTS + 1))

    if (( output_size > MAX_JPEG_BYTES )); then
        MAX_JPEG_BYTES=$output_size
        MAX_JPEG_FILE="$jpg_file"
    fi

    add_unique_dimension "${jpeg_width}x${jpeg_height}"

    if ! rm "$png_file"; then
        echo "WARNING: JPG was created, but PNG could not be removed: $png_file"
        FAILED=$((FAILED + 1))
        print_live_statistics
        continue
    fi

    output_size_kb=$(( (output_size + 1023) / 1024 ))
    if (( replacing_existing )); then
        echo "OK (replaced): ${jpg_file} (${output_size_kb} KB, ${jpeg_width}x${jpeg_height} px)"
    else
        echo "OK (created): ${jpg_file} (${output_size_kb} KB, ${jpeg_width}x${jpeg_height} px)"
    fi
    CONVERTED=$((CONVERTED + 1))
    print_live_statistics
done < <(find "$ROOT_DIR" \
    -type d -iname 'HAIER' -prune -o \
    -type f -iname '*.png' -print0)

if (( FOUND == 0 )); then
    echo "No PNG files were found outside folders named HAIER."
    echo
fi

echo "Finished."
echo "PNG files found: $FOUND"
echo "Converted and removed: $CONVERTED"
echo "Skipped: $SKIPPED"
echo "Errors: $FAILED"
echo "JPEG files created or replaced: $JPEG_OUTPUTS"
echo "Existing JPEGs replaced: $REPLACED"
echo
print_live_statistics final

if (( FAILED > 0 )); then
    exit 2
fi

exit 0
