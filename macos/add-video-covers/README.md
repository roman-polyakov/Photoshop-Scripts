# AddCoversRecursive.command

Adds JPEG/PNG cover artwork to all MOV/MP4 files in the same directory tree. The script changes media file metadata without making backups.

## Requirements

Requires ExifTool (`brew install exiftool`).

## Use

Copy the script to the folder with your media. From Terminal:

```bash
bash "AddCoversRecursive.command"
```

Or grant execution permission (`chmod +x "AddCoversRecursive.command"`) and open the `.command` file in Finder. Review the script and make backups before running on important files.
