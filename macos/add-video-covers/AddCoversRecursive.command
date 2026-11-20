#!/bin/bash

# Ask for an artwork image and add it to every MOV and MP4 file in this directory tree.
# MOV files use QuickTime Keys:Artwork.
# MP4 files use ItemList:CoverArt (the standard covr atom).

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

pause_before_exit() {
    echo
    read -r -p "Press Enter to close..."
}

# Check ExifTool.
if ! command -v exiftool >/dev/null 2>&1; then
    echo "ExifTool is not installed."
    echo "Install it with:"
    echo "brew install exiftool"
    pause_before_exit
    exit 1
fi

# Ask which image should be used as the cover.
echo "Enter the cover image filename."
echo "If only a filename is entered, the image must be next to this script."
echo "You may also enter a full path to a JPEG or PNG image."
echo
read -r -p "Cover image: " COVER_INPUT

if [[ -z "$COVER_INPUT" ]]; then
    echo "No cover image was specified."
    pause_before_exit
    exit 1
fi

# Remove matching quotation marks around a pasted path.
if [[ "$COVER_INPUT" == \"*\" && "$COVER_INPUT" == *\" ]]; then
    COVER_INPUT="${COVER_INPUT:1:${#COVER_INPUT}-2}"
elif [[ "$COVER_INPUT" == \'*\' && "$COVER_INPUT" == *\' ]]; then
    COVER_INPUT="${COVER_INPUT:1:${#COVER_INPUT}-2}"
fi

# Resolve a filename or relative path against the script directory.
if [[ "$COVER_INPUT" == /* ]]; then
    COVER_FILE="$COVER_INPUT"
else
    COVER_FILE="$SCRIPT_DIR/$COVER_INPUT"
fi

if [[ ! -f "$COVER_FILE" ]]; then
    echo "Cover image was not found:"
    echo "$COVER_FILE"
    echo
    echo "Enter the filename of a JPEG or PNG next to the script,"
    echo "or enter the full path to the image."
    pause_before_exit
    exit 1
fi

COVER_EXTENSION="${COVER_FILE##*.}"
COVER_EXTENSION="$(printf "%s" "$COVER_EXTENSION" | tr '[:upper:]' '[:lower:]')"

case "$COVER_EXTENSION" in
    jpg|jpeg|png)
        ;;
    *)
        echo "Unsupported cover format: .$COVER_EXTENSION"
        echo "Use a JPEG or PNG image."
        pause_before_exit
        exit 1
        ;;
esac

TOTAL=0
MOV_FOUND=0
MP4_FOUND=0
UPDATED=0
FAILED=0

echo "Root folder: $SCRIPT_DIR"
echo "Cover image: $COVER_FILE"
echo "Backups: disabled"

echo
echo "Searching for MOV and MP4 files..."
echo

# Process every matching file recursively without following directory symlinks.
while IFS= read -r -d '' VIDEO_FILE; do
    VIDEO_FILENAME="$(basename "$VIDEO_FILE")"
    VIDEO_EXTENSION="${VIDEO_FILE##*.}"
    VIDEO_EXTENSION="$(printf "%s" "$VIDEO_EXTENSION" | tr '[:upper:]' '[:lower:]')"

    TOTAL=$((TOTAL + 1))

    echo "[$TOTAL] $VIDEO_FILE"

    case "$VIDEO_EXTENSION" in
        mov)
            MOV_FOUND=$((MOV_FOUND + 1))

            if exiftool \
                -overwrite_original \
                "-Keys:Artwork<=$COVER_FILE" \
                "$VIDEO_FILE"; then

                echo "MOV artwork added: $VIDEO_FILENAME"
                UPDATED=$((UPDATED + 1))
            else
                echo "Error while updating MOV: $VIDEO_FILENAME"
                FAILED=$((FAILED + 1))
            fi
            ;;

        mp4)
            MP4_FOUND=$((MP4_FOUND + 1))

            if exiftool \
                -overwrite_original \
                "-ItemList:CoverArt<=$COVER_FILE" \
                "$VIDEO_FILE"; then

                echo "MP4 cover art added: $VIDEO_FILENAME"
                UPDATED=$((UPDATED + 1))
            else
                echo "Error while updating MP4: $VIDEO_FILENAME"
                FAILED=$((FAILED + 1))
            fi
            ;;
    esac

    echo
done < <(
    find "$SCRIPT_DIR" \
        -type f \
        \( -iname '*.mov' -o -iname '*.mp4' \) \
        -print0
)

echo "Finished."
echo "Files found: $TOTAL"
echo "MOV files: $MOV_FOUND"
echo "MP4 files: $MP4_FOUND"
echo "Successfully updated: $UPDATED"
echo "Errors: $FAILED"

if [[ "$TOTAL" -eq 0 ]]; then
    echo
    echo "No MOV or MP4 files were found in the directory tree."
fi

pause_before_exit

if [[ "$FAILED" -gt 0 ]]; then
    exit 1
fi

exit 0
