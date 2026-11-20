#!/bin/bash

# Directory containing this script
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

VIDEO_DIR="$SCRIPT_DIR/Video"
AUDIO_DIR="$SCRIPT_DIR/Audio"
RESULT_DIR="$SCRIPT_DIR/Result"

# Video encoding settings
VIDEO_CODEC="libx264"
VIDEO_PRESET="medium"
VIDEO_CRF="18"
PIXEL_FORMAT="yuv420p"

# Audio encoding settings
AUDIO_CODEC="aac"
AUDIO_BITRATE="256k"

pause_before_exit() {
    echo
    read -r -p "Press Enter to close..."
}

get_lowercase_extension() {
    local file_path="$1"
    local extension="${file_path##*.}"

    printf "%s" "$extension" | tr '[:upper:]' '[:lower:]'
}

is_video_extension() {
    case "$1" in
        mp4|mov|m4v|avi|mkv|webm)
            return 0
            ;;
        *)
            return 1
            ;;
    esac
}

is_audio_extension() {
    case "$1" in
        wav|mp3|m4a|aac|flac|aiff|aif|ogg)
            return 0
            ;;
        *)
            return 1
            ;;
    esac
}

get_unique_destination() {
    local source_file="$1"
    local destination_dir="$2"
    local filename
    local basename_without_extension
    local extension_with_dot
    local destination_file
    local suffix=2

    filename="$(basename "$source_file")"
    destination_file="$destination_dir/$filename"

    if [[ ! -e "$destination_file" ]]; then
        printf "%s" "$destination_file"
        return
    fi

    if [[ "$filename" == *.* && "$filename" != .* ]]; then
        basename_without_extension="${filename%.*}"
        extension_with_dot=".${filename##*.}"
    else
        basename_without_extension="$filename"
        extension_with_dot=""
    fi

    while [[ -e "$destination_file" ]]; do
        destination_file="$destination_dir/${basename_without_extension}_${suffix}${extension_with_dot}"
        suffix=$((suffix + 1))
    done

    printf "%s" "$destination_file"
}

# Check FFmpeg
if ! command -v ffmpeg >/dev/null 2>&1; then
    echo "FFmpeg is not installed."
    echo "Install it with:"
    echo "brew install ffmpeg"
    pause_before_exit
    exit 1
fi

# Check FFprobe
if ! command -v ffprobe >/dev/null 2>&1; then
    echo "FFprobe is not installed."
    echo "It is normally installed together with FFmpeg."
    pause_before_exit
    exit 1
fi

FOUND_VIDEO_FILES=()
FOUND_AUDIO_FILES=()

echo "Scanning the directory tree for media files..."
echo "Excluded folder: $RESULT_DIR"
echo

# Scan the entire directory tree, but completely exclude the Result folder.
while IFS= read -r -d '' FILE; do
    EXTENSION="$(get_lowercase_extension "$FILE")"

    if is_video_extension "$EXTENSION"; then
        FOUND_VIDEO_FILES+=("$FILE")
    elif is_audio_extension "$EXTENSION"; then
        FOUND_AUDIO_FILES+=("$FILE")
    fi
done < <(
    find "$SCRIPT_DIR" \
        -path "$RESULT_DIR" -prune -o \
        -type f -print0
)

echo "Video files found outside Result: ${#FOUND_VIDEO_FILES[@]}"
echo "Audio files found outside Result: ${#FOUND_AUDIO_FILES[@]}"
echo

# Both media types are required to create combinations.
if [[ ${#FOUND_VIDEO_FILES[@]} -eq 0 ]] ||
   [[ ${#FOUND_AUDIO_FILES[@]} -eq 0 ]]; then

    if [[ ${#FOUND_VIDEO_FILES[@]} -eq 0 ]]; then
        echo "No supported video files were found outside Result."
    fi

    if [[ ${#FOUND_AUDIO_FILES[@]} -eq 0 ]]; then
        echo "No supported audio files were found outside Result."
    fi

    echo "Processing has been stopped."
    pause_before_exit
    exit 1
fi

# Create the working directories only after both media types have been found.
if ! mkdir -p "$VIDEO_DIR" "$AUDIO_DIR" "$RESULT_DIR"; then
    echo "Could not create the required working folders."
    pause_before_exit
    exit 1
fi

MOVED_VIDEO=0
MOVED_AUDIO=0
ORGANIZATION_FAILED=0

echo "Organizing media files..."
echo

# Move video files that are not already anywhere inside the Video folder.
for SOURCE_FILE in "${FOUND_VIDEO_FILES[@]}"; do
    case "$SOURCE_FILE" in
        "$VIDEO_DIR"/*)
            continue
            ;;
    esac

    DESTINATION_FILE="$(get_unique_destination "$SOURCE_FILE" "$VIDEO_DIR")"

    echo "Move video:"
    echo "  From: $SOURCE_FILE"
    echo "  To:   $DESTINATION_FILE"

    if mv "$SOURCE_FILE" "$DESTINATION_FILE"; then
        MOVED_VIDEO=$((MOVED_VIDEO + 1))
    else
        echo "  Error: the video file could not be moved."
        ORGANIZATION_FAILED=$((ORGANIZATION_FAILED + 1))
    fi

    echo
done

# Move audio files that are not already anywhere inside the Audio folder.
for SOURCE_FILE in "${FOUND_AUDIO_FILES[@]}"; do
    case "$SOURCE_FILE" in
        "$AUDIO_DIR"/*)
            continue
            ;;
    esac

    DESTINATION_FILE="$(get_unique_destination "$SOURCE_FILE" "$AUDIO_DIR")"

    echo "Move audio:"
    echo "  From: $SOURCE_FILE"
    echo "  To:   $DESTINATION_FILE"

    if mv "$SOURCE_FILE" "$DESTINATION_FILE"; then
        MOVED_AUDIO=$((MOVED_AUDIO + 1))
    else
        echo "  Error: the audio file could not be moved."
        ORGANIZATION_FAILED=$((ORGANIZATION_FAILED + 1))
    fi

    echo
done

if [[ "$ORGANIZATION_FAILED" -gt 0 ]]; then
    echo "File organization finished with errors: $ORGANIZATION_FAILED"
    echo "Video and audio assembly has been stopped."
    pause_before_exit
    exit 1
fi

echo "Video files moved: $MOVED_VIDEO"
echo "Audio files moved: $MOVED_AUDIO"
echo

VIDEO_FILES=()
AUDIO_FILES=()

# Collect all supported video files recursively from the Video folder.
while IFS= read -r -d '' FILE; do
    EXTENSION="$(get_lowercase_extension "$FILE")"

    if is_video_extension "$EXTENSION"; then
        VIDEO_FILES+=("$FILE")
    fi
done < <(find "$VIDEO_DIR" -type f -print0)

# Collect all supported audio files recursively from the Audio folder.
while IFS= read -r -d '' FILE; do
    EXTENSION="$(get_lowercase_extension "$FILE")"

    if is_audio_extension "$EXTENSION"; then
        AUDIO_FILES+=("$FILE")
    fi
done < <(find "$AUDIO_DIR" -type f -print0)

# Verify the organized folders before processing.
if [[ ${#VIDEO_FILES[@]} -eq 0 ]] ||
   [[ ${#AUDIO_FILES[@]} -eq 0 ]]; then

    echo "The required files were not found after organization."
    echo "Video files in Video: ${#VIDEO_FILES[@]}"
    echo "Audio files in Audio: ${#AUDIO_FILES[@]}"
    pause_before_exit
    exit 1
fi

TOTAL_COMBINATIONS=$((${#VIDEO_FILES[@]} * ${#AUDIO_FILES[@]}))

COUNTER=1
CREATED=0
SKIPPED=0
FAILED=0

echo "Video files ready: ${#VIDEO_FILES[@]}"
echo "Audio files ready: ${#AUDIO_FILES[@]}"
echo "Total combinations: $TOTAL_COMBINATIONS"
echo "Result folder: $RESULT_DIR"
echo

# Create every Video x Audio combination.
for VIDEO_FILE in "${VIDEO_FILES[@]}"; do
    VIDEO_FILENAME="$(basename "$VIDEO_FILE")"
    VIDEO_NAME="${VIDEO_FILENAME%.*}"

    # Read the video duration.
    VIDEO_DURATION="$(
        ffprobe \
            -v error \
            -show_entries format=duration \
            -of default=noprint_wrappers=1:nokey=1 \
            "$VIDEO_FILE"
    )"

    if [[ -z "$VIDEO_DURATION" ]] ||
       [[ "$VIDEO_DURATION" == "N/A" ]]; then

        echo "Could not determine video duration:"
        echo "$VIDEO_FILENAME"
        echo

        FAILED=$((FAILED + ${#AUDIO_FILES[@]}))
        COUNTER=$((COUNTER + ${#AUDIO_FILES[@]}))
        continue
    fi

    for AUDIO_FILE in "${AUDIO_FILES[@]}"; do
        AUDIO_FILENAME="$(basename "$AUDIO_FILE")"
        AUDIO_NAME="${AUDIO_FILENAME%.*}"

        COUNTER_FORMATTED="$(printf "%02d" "$COUNTER")"

        OUTPUT_FILENAME="${COUNTER_FORMATTED}_${VIDEO_NAME}_${AUDIO_NAME}.mp4"
        OUTPUT_FILE="$RESULT_DIR/$OUTPUT_FILENAME"

        echo "[$COUNTER/$TOTAL_COMBINATIONS]"
        echo "Video: $VIDEO_FILENAME"
        echo "Audio: $AUDIO_FILENAME"

        # Do not overwrite an existing result.
        if [[ -e "$OUTPUT_FILE" ]]; then
            echo "Skipped: output file already exists."
            echo "Output: $OUTPUT_FILENAME"
            echo

            SKIPPED=$((SKIPPED + 1))
            COUNTER=$((COUNTER + 1))
            continue
        fi

        # Read the audio duration.
        AUDIO_DURATION="$(
            ffprobe \
                -v error \
                -show_entries format=duration \
                -of default=noprint_wrappers=1:nokey=1 \
                "$AUDIO_FILE"
        )"

        if [[ -z "$AUDIO_DURATION" ]] ||
           [[ "$AUDIO_DURATION" == "N/A" ]]; then

            echo "Could not determine audio duration."
            echo

            FAILED=$((FAILED + 1))
            COUNTER=$((COUNTER + 1))
            continue
        fi

        # Select the longer duration.
        OUTPUT_DURATION="$(
            awk \
                -v video_duration="$VIDEO_DURATION" \
                -v audio_duration="$AUDIO_DURATION" \
                'BEGIN {
                    if (video_duration >= audio_duration) {
                        printf "%.6f", video_duration
                    } else {
                        printf "%.6f", audio_duration
                    }
                }'
        )"

        echo "Video duration: $VIDEO_DURATION seconds"
        echo "Audio duration: $AUDIO_DURATION seconds"
        echo "Output duration: $OUTPUT_DURATION seconds"
        echo "Output: $OUTPUT_FILENAME"

        # Extend the video with its last frame.
        # Extend the audio with silence.
        # Limit the result to the longer source duration.
        if ffmpeg \
            -hide_banner \
            -loglevel error \
            -stats \
            -n \
            -i "$VIDEO_FILE" \
            -i "$AUDIO_FILE" \
            -filter_complex \
                "[0:v:0]tpad=stop_mode=clone:stop=-1[v];[1:a:0]apad[a]" \
            -map "[v]" \
            -map "[a]" \
            -t "$OUTPUT_DURATION" \
            -c:v "$VIDEO_CODEC" \
            -preset "$VIDEO_PRESET" \
            -crf "$VIDEO_CRF" \
            -pix_fmt "$PIXEL_FORMAT" \
            -c:a "$AUDIO_CODEC" \
            -b:a "$AUDIO_BITRATE" \
            -movflags +faststart \
            "$OUTPUT_FILE"; then

            echo "Created successfully."
            CREATED=$((CREATED + 1))
        else
            echo "FFmpeg error. The result was not created."
            FAILED=$((FAILED + 1))

            # Remove an incomplete output file.
            if [[ -f "$OUTPUT_FILE" ]]; then
                rm "$OUTPUT_FILE"
            fi
        fi

        echo
        COUNTER=$((COUNTER + 1))
    done
done

echo "Finished."
echo "Total combinations: $TOTAL_COMBINATIONS"
echo "Created: $CREATED"
echo "Existing files skipped: $SKIPPED"
echo "Errors: $FAILED"
echo "Result folder: $RESULT_DIR"

pause_before_exit

if [[ "$FAILED" -gt 0 ]]; then
    exit 1
fi

exit 0
