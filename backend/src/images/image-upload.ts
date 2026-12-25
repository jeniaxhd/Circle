import {
  applyDecorators,
  FileTypeValidator,
  ParseFilePipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';

export function UploadImage(path: string) {
  return applyDecorators(
    Post(path),
    UseInterceptors(
      FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
    ),
  );
}

export function ImageFile() {
  return UploadedFile(
    new ParseFilePipe({
      validators: [new FileTypeValidator({ fileType: /^image\/(jpeg|png)$/ })],
    }),
  );
}
