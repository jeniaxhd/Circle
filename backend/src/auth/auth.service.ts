import { ImagesService } from '../images/images.service.js';
import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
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
    const { accessToken } = await this.signToken(user.id, user.email);
    const refreshToken = randomBytes(32).toString('base64url');
    const sessionHours = dto.rememberMe ? 30 * 24 : 8;
    const expiresAt = new Date(Date.now() + sessionHours * 60 * 60 * 1000);

    await this.prisma.authSession.create({
      data: {
        userId: user.id,
        tokenHash: this.hashRefreshToken(refreshToken),
        expiresAt,
      },
    });

    return { accessToken, refreshToken, expiresAt };
  }

  async refresh(refreshToken: string | undefined) {
    if (!refreshToken) throw new UnauthorizedException();

    const session = await this.prisma.authSession.findUnique({
      where: {
        tokenHash: this.hashRefreshToken(refreshToken),
        expiresAt: { gt: new Date() },
      },
      select: { user: { select: { id: true, email: true } } },
    });

    if (!session) throw new UnauthorizedException();
    return this.signToken(session.user.id, session.user.email);
  }

  async logout(refreshToken: string | undefined) {
    if (!refreshToken) return;

    await this.prisma.authSession.deleteMany({
      where: { tokenHash: this.hashRefreshToken(refreshToken) },
    });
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

  private hashRefreshToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private async signToken(userId: number, email: string) {
    const accessToken = await this.jwtService.signAsync({ sub: userId, email });
    return { accessToken };
  }
}
