import { ImagesService } from '../images/images.service.js';
import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { JwtService } from '@nestjs/jwt';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly images: ImagesService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException('This email is already in use');
    }

    const passwordHash = await argon2.hash(dto.password);
    const user = await this.prisma.user.create({
      data: { email: dto.email, name: dto.name, passwordHash },
      select: { id: true, email: true },
    });
    return this.signToken(user.id, user.email);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user || !(await argon2.verify(user.passwordHash, dto.password))) {
      throw new UnauthorizedException('Wrong email or password');
    }

    return this.signToken(user.id, user.email);
  }

  async me(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, imageKey: true },
    });

    if (!user) {
      throw new UnauthorizedException();
    }

    return user;
  }

  async getImage(userId: number) {
    const user = await this.me(userId);
    return this.images.get(user.imageKey);
  }

  async changeImage(userId: number, file: Express.Multer.File | null) {
    const user = await this.me(userId);
    return this.images.change(user.imageKey, file, (tx, imageKey) =>
      tx.user.update({
        where: { id: userId, imageKey: user.imageKey },
        data: { imageKey },
        select: { id: true, name: true, email: true, imageKey: true },
      }),
    );
  }

  private async signToken(userId: number, email: string) {
    const accessToken = await this.jwtService.signAsync({ sub: userId, email });
    return { accessToken };
  }
}
