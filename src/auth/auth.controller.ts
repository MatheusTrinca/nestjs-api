import { Body, Controller, Post, UseFilters, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthErrorFilter } from './filters/auth-error.filter';
import { RegisterDto } from './dto/register.dto';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { Role } from 'generated/prisma/enums';
import { JwtRefreshAuthGuard } from './guards/jwt-refresh-auth.guard';

@Controller('auth')
@UseFilters(AuthErrorFilter)
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto.email, dto.password);
  }

  @Post('login')
  @UseGuards(LocalAuthGuard)
  login(@CurrentUser() user: { id: string; email: string; role: Role }) {
    return this.authService.login(user.id, user.email, user.role);
  }

  @Post('refresh')
  @UseGuards(JwtRefreshAuthGuard)
  refresh(@CurrentUser() user: { id: string; refreshToken: string }) {
    return this.authService.refreshTokens(user.id, user.refreshToken);
  }

  @Post('logout')
  @UseGuards(JwtRefreshAuthGuard)
  logout(@CurrentUser() user: { id: string }) {
    return this.authService.logout(user.id);
  }
}
