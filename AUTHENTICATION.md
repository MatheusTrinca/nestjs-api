# Guia de Autenticação (JWT + Refresh Token + Passport)

Este guia é um passo a passo para você implementar autenticação neste projeto,
seguindo os padrões que já existem no repo (Prisma, DTOs com `class-validator`,
erros customizados + `ExceptionFilter`, `ConfigModule` com Joi).

Objetivo final:
- `UsersModule`: dono do model `User` e do `UsersService`.
- `AuthModule`: registro, login, refresh token e logout, usando Passport
  (`passport-local` para login, `passport-jwt` para proteger rotas e validar
  o refresh token).

Vá implementando **na ordem**. Cada passo indica o que instalar/criar e o
código completo. Não copie tudo de uma vez — entenda cada arquivo antes de
seguir pro próximo.

---

## 0. Instalar dependências

```bash
npm install @nestjs/jwt @nestjs/passport passport passport-jwt passport-local bcrypt
npm install -D @types/passport-jwt @types/passport-local @types/bcrypt
```

- `@nestjs/jwt`: assina e valida os JWTs (access e refresh).
- `@nestjs/passport` + `passport`: integração do Nest com o Passport (guards, `AuthGuard`).
- `passport-jwt`: strategy que extrai/valida o JWT do header `Authorization`.
- `passport-local`: strategy que valida `email`/`password` no login.
- `bcrypt`: hash de senha e do refresh token.

---

## 1. Variáveis de ambiente

Adicione no seu `.env` (crie o arquivo se não existir):

```
JWT_ACCESS_SECRET=troque-por-um-valor-aleatorio-grande
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_SECRET=troque-por-outro-valor-aleatorio-grande
JWT_REFRESH_EXPIRES_IN=7d
```

> Use dois segredos diferentes para access e refresh. Se algum dia você
> precisar invalidar só os access tokens (ex: vazamento), o refresh
> continua íntegro, e vice-versa.

Atualize `src/config/env.validation.ts` para validar essas variáveis, seguindo
o padrão que já existe pra `DATABASE_URL`:

```ts
// src/config/env.validation.ts
import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  DATABASE_URL: Joi.string().required(),
  PORT: Joi.number().default(3000),
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  JWT_ACCESS_SECRET: Joi.string().required(),
  JWT_ACCESS_EXPIRES_IN: Joi.string().default('15m'),
  JWT_REFRESH_SECRET: Joi.string().required(),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),
});
```

Crie `src/config/jwt.config.ts`, no mesmo estilo de `database.config.ts`:

```ts
// src/config/jwt.config.ts
import { registerAs } from '@nestjs/config';

export interface JwtConfig {
  accessSecret: string;
  accessExpiresIn: string;
  refreshSecret: string;
  refreshExpiresIn: string;
}

export default registerAs(
  'jwt',
  (): JwtConfig => ({
    accessSecret: process.env.JWT_ACCESS_SECRET || '',
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET || '',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  }),
);
```

Registre esse config no `AppModule` (`src/app.module.ts`), junto com o `databaseConfig`:

```ts
import jwtConfig from './config/jwt.config';

ConfigModule.forRoot({
  isGlobal: true,
  load: [databaseConfig, jwtConfig],
  validationSchema: envValidationSchema,
}),
```

---

## 2. Model `User` no Prisma

Edite `prisma/schema.prisma` e adicione o model abaixo (mantém o `Product` como está):

```prisma
model User {
  id                 String   @id @default(cuid())
  email              String   @unique
  password           String
  hashedRefreshToken String?
  createdAt          DateTime @default(now())
  updatedAt          DateTime @updatedAt
}
```

Notas:
- `password` guarda o **hash** (bcrypt), nunca a senha em texto puro.
- `hashedRefreshToken` guarda o **hash do refresh token atual** do usuário
  (nullable porque, deslogado, o campo fica `null`). Nunca guarde o refresh
  token em texto puro — se o banco vazar, um token em texto puro vira uma
  sessão válida pra sempre (até expirar).

Rode a migration:

```bash
npx prisma migrate dev --name add-user
```

Isso regenera o client em `generated/prisma`, igual já acontece pro `Product`.

---

## 3. `UsersModule`

Estrutura:

```
src/users/
  users.module.ts
  users.service.ts
  users.service.spec.ts
  errors.ts
```

### `src/users/errors.ts`

Segue o padrão de `src/products/admin/errors.ts`:

```ts
export class UserAlreadyExistsError extends Error {
  constructor(email: string) {
    super(`User with email "${email}" already exists.`);
  }
}
```

(O `NotFoundError` genérico já existe em `src/common/errors.ts` — reuse ele
quando precisar de "usuário não encontrado".)

### `src/users/users.service.ts`

```ts
import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { Prisma } from 'generated/prisma/client';
import { UserAlreadyExistsError } from './errors';

@Injectable()
export class UsersService {
  constructor(private readonly prismaService: PrismaService) {}

  async create(data: Prisma.UserCreateInput) {
    const userExists = await this.prismaService.user.findUnique({
      where: { email: data.email },
    });

    if (userExists) {
      throw new UserAlreadyExistsError(data.email);
    }

    return this.prismaService.user.create({ data });
  }

  findByEmail(email: string) {
    return this.prismaService.user.findUnique({ where: { email } });
  }

  findById(id: string) {
    return this.prismaService.user.findUnique({ where: { id } });
  }

  updateHashedRefreshToken(id: string, hashedRefreshToken: string | null) {
    return this.prismaService.user.update({
      where: { id },
      data: { hashedRefreshToken },
    });
  }
}
```

Por que `UsersService` não faz hash de senha nem emite token? Porque isso é
responsabilidade de autenticação, não de "dono dos dados do usuário". O
`UsersService` só sabe persistir/consultar. Quem decide *como* autenticar é o
`AuthService`.

### `src/users/users.module.ts`

```ts
import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
```

> O `PrismaModule` não é `@Global()` neste projeto (veja `src/prisma/prisma.module.ts`),
> então precisa importar explicitamente em todo módulo que usa `PrismaService`.

### `src/users/users.service.spec.ts`

Escreva testes seguindo o padrão de `admin-products.service.spec.ts`
(mock do `PrismaService` com `jest.fn()` nos métodos usados). No mínimo cubra:
- `create` cria quando email não existe.
- `create` lança `UserAlreadyExistsError` quando email já existe.
- `findByEmail` retorna `null` quando não encontra.

---

## 4. `AuthModule`

Estrutura final:

```
src/auth/
  dto/
    register.dto.ts
    login.dto.ts
  strategies/
    local.strategy.ts
    jwt-access.strategy.ts
    jwt-refresh.strategy.ts
  guards/
    local-auth.guard.ts
    jwt-access-auth.guard.ts
    jwt-refresh-auth.guard.ts
  decorators/
    current-user.decorator.ts
  filters/
    auth-error.filter.ts
  errors.ts
  auth.module.ts
  auth.service.ts
  auth.service.spec.ts
  auth.controller.ts
  auth.controller.spec.ts
```

### 4.1 DTOs

```ts
// src/auth/dto/register.dto.ts
import { IsEmail, IsString, MinLength } from 'class-validator';

export class RegisterDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;
}
```

```ts
// src/auth/dto/login.dto.ts
import { IsEmail, IsString } from 'class-validator';

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  password: string;
}
```

### 4.2 Erros + filter

```ts
// src/auth/errors.ts
export class InvalidCredentialsError extends Error {
  constructor() {
    super('Invalid email or password.');
  }
}

export class InvalidRefreshTokenError extends Error {
  constructor() {
    super('Invalid or expired refresh token.');
  }
}
```

Filter (segue o mesmo molde de `NotFoundErrorFilter`), retornando 401:

```ts
// src/auth/filters/auth-error.filter.ts
import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import { Response } from 'express';
import { InvalidCredentialsError, InvalidRefreshTokenError } from '../errors';

@Catch(InvalidCredentialsError, InvalidRefreshTokenError)
export class AuthErrorFilter implements ExceptionFilter {
  catch(
    exception: InvalidCredentialsError | InvalidRefreshTokenError,
    host: ArgumentsHost,
  ) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    response.status(401).json({
      statusCode: 401,
      message: exception.message,
    });
  }
}
```

### 4.3 `AuthService` — o coração da lógica

```ts
// src/auth/auth.service.ts
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigType } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { UsersService } from 'src/users/users.service';
import jwtConfig from 'src/config/jwt.config';
import { InvalidCredentialsError, InvalidRefreshTokenError } from './errors';

const SALT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    @Inject(jwtConfig.KEY)
    private readonly jwtConfiguration: ConfigType<typeof jwtConfig>,
  ) {}

  async register(email: string, password: string) {
    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await this.usersService.create({
      email,
      password: hashedPassword,
    });

    return this.issueTokens(user.id, user.email);
  }

  async validateUser(email: string, password: string) {
    const user = await this.usersService.findByEmail(email);

    if (!user) {
      throw new InvalidCredentialsError();
    }

    const passwordMatches = await bcrypt.compare(password, user.password);

    if (!passwordMatches) {
      throw new InvalidCredentialsError();
    }

    return user;
  }

  async login(userId: string, email: string) {
    return this.issueTokens(userId, email);
  }

  async refreshTokens(userId: string, refreshToken: string) {
    const user = await this.usersService.findById(userId);

    if (!user || !user.hashedRefreshToken) {
      throw new InvalidRefreshTokenError();
    }

    const refreshTokenMatches = await bcrypt.compare(
      refreshToken,
      user.hashedRefreshToken,
    );

    if (!refreshTokenMatches) {
      throw new InvalidRefreshTokenError();
    }

    // rotação: todo refresh gera um par novo e invalida o anterior
    return this.issueTokens(user.id, user.email);
  }

  async logout(userId: string) {
    await this.usersService.updateHashedRefreshToken(userId, null);
  }

  private async issueTokens(userId: string, email: string) {
    const payload = { sub: userId, email };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.jwtConfiguration.accessSecret,
        expiresIn: this.jwtConfiguration.accessExpiresIn,
      }),
      this.jwtService.signAsync(payload, {
        secret: this.jwtConfiguration.refreshSecret,
        expiresIn: this.jwtConfiguration.refreshExpiresIn,
      }),
    ]);

    const hashedRefreshToken = await bcrypt.hash(refreshToken, SALT_ROUNDS);
    await this.usersService.updateHashedRefreshToken(
      userId,
      hashedRefreshToken,
    );

    return { accessToken, refreshToken };
  }
}
```

Pontos pra você entender (e conseguir explicar na entrevista):
- `sub` é o claim padrão do JWT pra "subject" (quem é o dono do token) —
  por convenção guardamos o `id` do usuário ali.
- Rotação de refresh token: a cada `refreshTokens`, geramos um par novo e
  substituímos o hash salvo. Isso significa que um refresh token só pode ser
  usado **uma vez**; se alguém roubar um refresh token antigo e tentar usá-lo
  depois que o dono já deu refresh, o hash não bate mais e a request falha.
  Isso é chamado de "refresh token rotation" e é uma boa prática que vale
  citar em entrevista.
- Nunca comparamos senha/token com `===`. Sempre `bcrypt.compare`, que evita
  timing attacks e lida com o salt embutido no hash.

### 4.4 Strategies

**Local (login por email/senha):**

```ts
// src/auth/strategies/local.strategy.ts
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-local';
import { AuthService } from '../auth.service';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly authService: AuthService) {
    super({ usernameField: 'email' });
  }

  validate(email: string, password: string) {
    return this.authService.validateUser(email, password);
  }
}
```

O Passport chama `validate()` automaticamente; o que ele retornar vira
`request.user`. Como `validateUser` já lança `InvalidCredentialsError` em
caso de erro, não precisa tratar nada aqui.

**JWT de acesso (protege rotas):**

```ts
// src/auth/strategies/jwt-access.strategy.ts
import { Inject, Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigType } from '@nestjs/config';
import jwtConfig from 'src/config/jwt.config';

@Injectable()
export class JwtAccessStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    @Inject(jwtConfig.KEY)
    jwtConfiguration: ConfigType<typeof jwtConfig>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtConfiguration.accessSecret,
    });
  }

  validate(payload: { sub: string; email: string }) {
    // o que voltar aqui vira request.user nas rotas protegidas
    return { id: payload.sub, email: payload.email };
  }
}
```

**JWT de refresh (valida o refresh token e expõe ele pro service, porque
precisamos comparar com o hash salvo):**

```ts
// src/auth/strategies/jwt-refresh.strategy.ts
import { Inject, Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigType } from '@nestjs/config';
import { Request } from 'express';
import jwtConfig from 'src/config/jwt.config';

@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(
  Strategy,
  'jwt-refresh',
) {
  constructor(
    @Inject(jwtConfig.KEY)
    jwtConfiguration: ConfigType<typeof jwtConfig>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtConfiguration.refreshSecret,
      passReqToCallback: true,
    });
  }

  validate(req: Request, payload: { sub: string; email: string }) {
    const refreshToken = ExtractJwt.fromAuthHeaderAsBearerToken()(req);
    return { id: payload.sub, email: payload.email, refreshToken };
  }
}
```

Repare que cada strategy tem um **nome** (`'jwt'` e `'jwt-refresh'`) — é assim
que os guards sabem qual strategy usar.

### 4.5 Guards

```ts
// src/auth/guards/local-auth.guard.ts
import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class LocalAuthGuard extends AuthGuard('local') {}
```

```ts
// src/auth/guards/jwt-access-auth.guard.ts
import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAccessAuthGuard extends AuthGuard('jwt') {}
```

```ts
// src/auth/guards/jwt-refresh-auth.guard.ts
import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtRefreshAuthGuard extends AuthGuard('jwt-refresh') {}
```

### 4.6 Decorator `@CurrentUser()`

```ts
// src/auth/decorators/current-user.decorator.ts
import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
```

### 4.7 `AuthController`

```ts
// src/auth/auth.controller.ts
import { Body, Controller, Post, UseFilters, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { JwtRefreshAuthGuard } from './guards/jwt-refresh-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { AuthErrorFilter } from './filters/auth-error.filter';

@UseFilters(AuthErrorFilter)
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto.email, dto.password);
  }

  @UseGuards(LocalAuthGuard)
  @Post('login')
  login(@CurrentUser() user: { id: string; email: string }) {
    return this.authService.login(user.id, user.email);
  }

  @UseGuards(JwtRefreshAuthGuard)
  @Post('refresh')
  refresh(@CurrentUser() user: { id: string; refreshToken: string }) {
    return this.authService.refreshTokens(user.id, user.refreshToken);
  }

  @UseGuards(JwtRefreshAuthGuard)
  @Post('logout')
  async logout(@CurrentUser() user: { id: string }) {
    await this.authService.logout(user.id);
  }
}
```

Note que `@Post('login')` não recebe `@Body()` — quem valida email/senha é o
`LocalAuthGuard` (via `LocalStrategy`), e o resultado já chega pronto em
`request.user`.

### 4.8 `AuthModule`

```ts
// src/auth/auth.module.ts
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { UsersModule } from 'src/users/users.module';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { LocalStrategy } from './strategies/local.strategy';
import { JwtAccessStrategy } from './strategies/jwt-access.strategy';
import { JwtRefreshStrategy } from './strategies/jwt-refresh.strategy';

@Module({
  imports: [UsersModule, PassportModule, JwtModule.register({})],
  controllers: [AuthController],
  providers: [
    AuthService,
    LocalStrategy,
    JwtAccessStrategy,
    JwtRefreshStrategy,
  ],
  exports: [AuthService],
})
export class AuthModule {}
```

`JwtModule.register({})` fica vazio de propósito: cada token (access/refresh)
define seu próprio `secret`/`expiresIn` na hora de assinar, dentro do
`AuthService` (veja `issueTokens`). Isso evita ter que instanciar dois
`JwtService` diferentes.

### 4.9 Proteger uma rota existente (exemplo)

Pra ver funcionando, proteja o `AdminProductsController` com o guard de
acesso:

```ts
// src/products/admin/admin-products.controller.ts
import { UseGuards } from '@nestjs/common';
import { JwtAccessAuthGuard } from 'src/auth/guards/jwt-access-auth.guard';

@UseGuards(JwtAccessAuthGuard)
@UseFilters(ProductAlreadyExistsErrorFilter)
@Controller('products')
export class AdminProductsController {
  // ...
}
```

---

## 5. Registrar tudo no `AppModule`

```ts
// src/app.module.ts
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [databaseConfig, jwtConfig],
      validationSchema: envValidationSchema,
    }),
    PrismaModule,
    ProductsModule,
    UsersModule,
    AuthModule,
  ],
})
export class AppModule {}
```

---

## 6. Testes

Siga o padrão de `admin-products.service.spec.ts` / `admin-products.controller.spec.ts`:
mocke `UsersService`, `JwtService` e o `jwtConfig` provider nos testes do
`AuthService`. Casos mínimos a cobrir:

- `register`: cria usuário e retorna tokens.
- `validateUser`: lança `InvalidCredentialsError` se usuário não existe.
- `validateUser`: lança `InvalidCredentialsError` se senha não confere.
- `refreshTokens`: lança `InvalidRefreshTokenError` se hash não bate.
- `refreshTokens`: gera novo par e sobrescreve o hash salvo (rotação).
- `logout`: zera o `hashedRefreshToken`.

Pra mockar `bcrypt` no Jest, use `jest.mock('bcrypt')` e controle o retorno
de `compare`/`hash` por teste.

---

## 7. Testar manualmente (depois de tudo implementado)

```bash
npm run start:dev
```

```bash
# registrar
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"a@a.com","password":"12345678"}'

# login
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"a@a.com","password":"12345678"}'

# usar o accessToken retornado
curl http://localhost:3000/products \
  -H "Authorization: Bearer <accessToken>"

# usar o refreshToken retornado pra pegar um par novo
curl -X POST http://localhost:3000/auth/refresh \
  -H "Authorization: Bearer <refreshToken>"
```

---

## 8. Checklist de progresso

- [ ] Dependências instaladas
- [ ] `.env` + `env.validation.ts` + `jwt.config.ts`
- [ ] Model `User` no Prisma + migration
- [ ] `UsersModule` (service, errors, testes)
- [ ] DTOs de `register`/`login`
- [ ] `AuthService` (register, validateUser, login, refreshTokens, logout)
- [ ] Strategies (local, jwt-access, jwt-refresh)
- [ ] Guards (local, jwt-access, jwt-refresh)
- [ ] `@CurrentUser()` decorator
- [ ] `AuthController` + filter de erros
- [ ] `AuthModule` registrado no `AppModule`
- [ ] `AdminProductsController` protegido com `JwtAccessAuthGuard`
- [ ] Testes unitários de `AuthService`/`UsersService`
- [ ] Testado manualmente com curl/Postman

---

## 9. Perguntas que provavelmente vão te fazer na entrevista

Pense nas respostas enquanto implementa — todas têm a ver com decisões
tomadas neste guia:

1. Por que dois secrets diferentes para access e refresh token?
2. Por que o refresh token fica com hash no banco em vez de texto puro?
3. O que é "refresh token rotation" e que problema ela resolve?
4. Por que o access token tem vida curta e o refresh token vida longa?
5. O que aconteceria se você comparasse senhas com `===` em vez de `bcrypt.compare`?
6. Qual a diferença entre uma Strategy e um Guard no Passport/Nest?
7. Como você invalidaria todas as sessões de um usuário (ex: ele reportou que a conta foi comprometida)? *(dica: apagar/trocar o `hashedRefreshToken` já invalida o refresh; mas o access token antigo continua válido até expirar — por isso ele deve ter vida curta)*
