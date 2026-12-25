import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { ImageFile, UploadImage } from '../images/image-upload.js';
import { CurrentUserId } from './current-user.decorator.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUserId() userId: number) {
    return this.authService.me(userId);
  }

  @UseGuards(JwtAuthGuard)
  @UploadImage('me/image')
  uploadImage(
    @CurrentUserId() userId: number,
    @ImageFile() file: Express.Multer.File,
  ) {
    return this.authService.changeImage(userId, file);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/image')
  getImage(@CurrentUserId() userId: number) {
    return this.authService.getImage(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('me/image')
  @HttpCode(204)
  removeImage(@CurrentUserId() userId: number) {
    return this.authService.changeImage(userId, null);
  }
}
