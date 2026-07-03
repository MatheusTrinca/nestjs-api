# Guia de Autenticação (JWT + Refresh Token + Passport)

Este guia é um passo a passo para você implementar autenticação neste projeto,
seguindo os padrões que já existem no repo (Prisma, DTOs com `class-validator`,
erros customizados + `ExceptionFilter`, `ConfigModule` com Joi).

Objetivo final:
- `UsersModule`: dono do model `User` e do `UsersService`.
- `AuthModule`: registro, login, refresh token e logout, usando Passport
  (`passport-local` para login, `passport-jwt` para proteger rotas e validar
  o refresh token).
- Autorização por **role** (`CUSTOMER` e `ADMIN`), reaproveitando a separação
  que o projeto já tem entre `products/public` (qualquer um acessa) e
  `products/admin` (só `ADMIN`).

Vá implementando **na ordem**. Cada passo indica o que instalar/criar e o
código completo. Não copie tudo de uma vez — entenda cada arquivo antes de
seguir pro próximo.

---

## 0. Por que Passport, e não "na mão" (raw)?

Antes de instalar qualquer coisa, vale entender o que o Passport realmente
resolve, porque é uma pergunta clássica de entrevista: "por que usar uma lib
em vez de implementar você mesmo?"

Sem Passport, você mesmo escreveria um `Guard` que faz tudo manualmente: lê o
header `Authorization`, extrai o token, chama `jwtService.verifyAsync`, trata
token ausente/inválido/expirado, e seta `request.user`. Por exemplo:

```ts
// Guard "raw", sem Passport — só pra fins de comparação
@Injectable()
export class RawJwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const token = request.headers.authorization?.split(' ')[1];

    if (!token) {
      throw new UnauthorizedException();
    }

    try {
      const payload = await this.jwtService.verifyAsync(token, {
        secret: 'access-secret-aqui',
      });
      request.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
```

Isso é, essencialmente, o que o `passport-jwt` já faz por baixo dos panos.
Com Passport, essa extração/verificação vira uma `Strategy`
(`JwtAccessStrategy`, seção 5.4 abaixo), e o `AuthGuard('jwt')` do
`@nestjs/passport` já sabe rodar essa strategy, tratar os erros e popular
`request.user`. Você só escreve o `validate()` — a parte que muda de projeto
pra projeto (ex: o que fazer com o payload decodificado).

| | Passport | Raw |
|---|---|---|
| Código a escrever | Menos — só o `validate()` de cada strategy | Mais — extração do header, verificação do token, tratamento de erro, tudo manual |
| Padrão da comunidade Nest | Sim, é o que a documentação oficial usa | Não, é "fazer do seu jeito" |
| Adicionar uma nova forma de login depois (ex: Google OAuth) | Fácil — só plugar outra strategy | Difícil — reescreve o guard |
| Mostra que você entende o mecanismo por baixo | Menos evidente (a lib esconde os detalhes) | Mais evidente — mas mais código pra manter |
| Curva de aprendizado | Precisa entender o conceito de Strategy + Guard do Passport (uma camada a mais) | Mais direto, só Nest puro |

Este guia segue com Passport porque é o padrão esperado num projeto Nest e
reduz a chance de você introduzir um bug sutil na verificação do token (ex:
esquecer de checar expiração). Mas se quiser aprofundar de verdade, um bom
exercício **antes** de seguir o guia é implementar o `RawJwtAuthGuard` acima,
ver funcionando, e só depois trocar pela versão com Passport — assim você
entende os dois lados e consegue justificar a escolha na entrevista.

---

## 1. Instalar dependências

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

## 2. Variáveis de ambiente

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

## 3. Model `User` no Prisma

Edite `prisma/schema.prisma` e adicione o enum e o model abaixo (mantém o `Product` como está):

```prisma
enum Role {
  CUSTOMER
  ADMIN
}

model User {
  id                 String   @id @default(cuid())
  email              String   @unique
  password           String
  role               Role     @default(CUSTOMER)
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
- `role` define o que o usuário pode acessar. Todo usuário criado via
  `POST /auth/register` nasce `CUSTOMER` — ninguém deve conseguir se
  autopromover a `ADMIN` mandando `role` no body do registro (por isso o DTO
  de registro, mais abaixo, não tem campo `role`). Pra criar o primeiro
  admin, use o `prisma/seed.ts` ou atualize direto no banco.

Rode a migration:

```bash
npx prisma migrate dev --name add-user
```

Isso regenera o client em `generated/prisma`, igual já acontece pro `Product`.

---

## 4. `UsersModule`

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

## 5. `AuthModule`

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

### 5.1 DTOs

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

Propositalmente **sem campo `role`** — se o DTO aceitasse role, qualquer
pessoa poderia se registrar como `ADMIN` mandando `"role": "ADMIN"` no body.
A role de um usuário só deve mudar por ação de outro admin (rota separada,
fora do escopo deste guia) ou via seed.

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

### 5.2 Erros + filter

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

### 5.3 `AuthService` — o coração da lógica

```ts
// src/auth/auth.service.ts
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigType } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { UsersService } from 'src/users/users.service';
import jwtConfig from 'src/config/jwt.config';
import { Role } from 'generated/prisma/client';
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
    // role nunca vem do caller: todo registro nasce CUSTOMER (default do schema)
    const user = await this.usersService.create({
      email,
      password: hashedPassword,
    });

    return this.issueTokens(user.id, user.email, user.role);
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

  async login(userId: string, email: string, role: Role) {
    return this.issueTokens(userId, email, role);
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
    // repare que a role vem do banco de novo aqui, não do token antigo —
    // se o admin rebaixar o usuário no meio da sessão, o próximo refresh já reflete isso
    return this.issueTokens(user.id, user.email, user.role);
  }

  async logout(userId: string) {
    await this.usersService.updateHashedRefreshToken(userId, null);
  }

  private async issueTokens(userId: string, email: string, role: Role) {
    const payload = { sub: userId, email, role };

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

### 5.4 Strategies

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

  validate(payload: { sub: string; email: string; role: Role }) {
    // o que voltar aqui vira request.user nas rotas protegidas
    return { id: payload.sub, email: payload.email, role: payload.role };
  }
}
```

(`Role` vem de `import { Role } from 'generated/prisma/client';`, igual no `AuthService`.)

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

  validate(req: Request, payload: { sub: string; email: string; role: Role }) {
    const refreshToken = ExtractJwt.fromAuthHeaderAsBearerToken()(req);
    return {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
      refreshToken,
    };
  }
}
```

Repare que cada strategy tem um **nome** (`'jwt'` e `'jwt-refresh'`) — é assim
que os guards sabem qual strategy usar.

### 5.5 Guards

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

### 5.6 Roles (`@Roles()` + `RolesGuard`)

Autenticar (saber quem é o usuário) e autorizar (saber o que ele pode fazer)
são coisas diferentes. Os guards de JWT resolvem autenticação; agora
precisamos de um guard de autorização que olhe a `role` do usuário.

```ts
// src/auth/decorators/roles.decorator.ts
import { SetMetadata } from '@nestjs/common';
import { Role } from 'generated/prisma/client';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
```

```ts
// src/auth/guards/roles.guard.ts
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from 'generated/prisma/client';
import { ROLES_KEY } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    return requiredRoles.includes(user?.role);
  }
}
```

Pontos importantes:
- `RolesGuard` **não substitui** o `JwtAccessAuthGuard` — ele só sabe ler
  `request.user.role`, então precisa rodar *depois* que o JWT já autenticou o
  usuário e populou `request.user`. Por isso os dois guards sempre aparecem
  juntos: `@UseGuards(JwtAccessAuthGuard, RolesGuard)`.
- `getAllAndOverride` permite decorar tanto o controller inteiro quanto um
  método específico, e o método tem prioridade sobre a classe.
- Se a rota não tiver `@Roles(...)`, o guard deixa passar qualquer usuário
  autenticado — a restrição é opt-in, não opt-out. Isso é importante: esquecer
  o `@Roles()` numa rota não bloqueia por engano, então tenha cuidado ao criar
  rotas novas de admin.

### 5.7 Decorator `@CurrentUser()`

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

### 5.8 `AuthController`

```ts
// src/auth/auth.controller.ts
import { Body, Controller, Post, UseFilters, UseGuards } from '@nestjs/common';
import { Role } from 'generated/prisma/client';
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
  login(@CurrentUser() user: { id: string; email: string; role: Role }) {
    return this.authService.login(user.id, user.email, user.role);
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

### 5.9 `AuthModule`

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
import { RolesGuard } from './guards/roles.guard';

@Module({
  imports: [UsersModule, PassportModule, JwtModule.register({})],
  controllers: [AuthController],
  providers: [
    AuthService,
    LocalStrategy,
    JwtAccessStrategy,
    JwtRefreshStrategy,
    RolesGuard,
  ],
  exports: [AuthService],
})
export class AuthModule {}
```

`JwtModule.register({})` fica vazio de propósito: cada token (access/refresh)
define seu próprio `secret`/`expiresIn` na hora de assinar, dentro do
`AuthService` (veja `issueTokens`). Isso evita ter que instanciar dois
`JwtService` diferentes.

### 5.10 Proteger uma rota existente com role (exemplo)

O projeto já separa `products/admin` (CRUD completo) de `products` público
(`src/products/products.controller.ts`, só leitura). Isso mapeia direto pras
roles: o público continua sem guard nenhum, e o admin passa a exigir
`ADMIN`:

```ts
// src/products/admin/admin-products.controller.ts
import { UseFilters, UseGuards } from '@nestjs/common';
import { Role } from 'generated/prisma/client';
import { JwtAccessAuthGuard } from 'src/auth/guards/jwt-access-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';

@UseGuards(JwtAccessAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
@UseFilters(ProductAlreadyExistsErrorFilter)
@Controller('products')
export class AdminProductsController {
  // ...
}
```

Note a ordem dos guards em `@UseGuards`: primeiro autentica (`JwtAccessAuthGuard`
popula `request.user`), depois autoriza (`RolesGuard` lê `request.user.role`).
Se você inverter a ordem, o `RolesGuard` roda sem `request.user` definido e
todo mundo cai no `403`/`401` errado.

O `products.controller.ts` público (`src/products/products.controller.ts`)
não precisa de nenhum guard — qualquer visitante, autenticado ou não, pode
listar produtos. Isso também é uma decisão pra você conseguir justificar: nem
toda rota precisa de autenticação, só as que expõem dados sensíveis ou fazem
mutação.

---

## 6. Registrar tudo no `AppModule`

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

## 7. Testes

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

## 8. Testar manualmente (depois de tudo implementado)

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

## 9. Checklist de progresso

- [ ] Dependências instaladas
- [ ] `.env` + `env.validation.ts` + `jwt.config.ts`
- [ ] `enum Role` + Model `User` no Prisma + migration
- [ ] `UsersModule` (service, errors, testes)
- [ ] DTOs de `register`/`login` (sem campo `role`)
- [ ] `AuthService` (register, validateUser, login, refreshTokens, logout — todos propagando `role`)
- [ ] Strategies (local, jwt-access, jwt-refresh — todas incluindo `role` no payload/`request.user`)
- [ ] Guards de autenticação (local, jwt-access, jwt-refresh)
- [ ] `@Roles()` decorator + `RolesGuard`
- [ ] `@CurrentUser()` decorator
- [ ] `AuthController` + filter de erros
- [ ] `AuthModule` registrado no `AppModule`
- [ ] `AdminProductsController` protegido com `JwtAccessAuthGuard` + `RolesGuard` + `@Roles(Role.ADMIN)`
- [ ] `products.controller.ts` público continua sem guard
- [ ] Testes unitários de `AuthService`/`UsersService`/`RolesGuard`
- [ ] Testado manualmente com curl/Postman (incluindo um `CUSTOMER` recebendo 403 em rota de admin)

---

## 10. Perguntas que provavelmente vão te fazer na entrevista

Pense nas respostas enquanto implementa — todas têm a ver com decisões
tomadas neste guia:

1. **Why use two different secrets for the access and refresh tokens?**
   Because they're different trust boundaries. The access token is sent on
   almost every request, so it's more exposed (logs, proxies, browser
   memory). Keeping the refresh secret separate means that if the access
   secret ever leaks, an attacker still can't forge refresh tokens (and vice
   versa) — you can rotate one secret without invalidating the other.

2. **Why does the refresh token get stored as a hash in the database instead of plain text?**
   Same reasoning as passwords: if the database leaks, a plain-text refresh
   token is immediately usable to impersonate every user, potentially for as
   long as the token's expiration (days). A hash can't be reversed back into
   a usable token, so a DB leak alone isn't enough to hijack sessions.

3. **What is "refresh token rotation" and what problem does it solve?**
   Every time `/auth/refresh` is called, a brand-new access/refresh pair is
   issued and the stored hash is overwritten, so each refresh token is only
   valid for a single use. This limits the damage of a stolen refresh token:
   if it's used once, the legitimate user's next refresh attempt will fail
   (hash mismatch), which is a signal a token was compromised.

4. **Why does the access token have a short lifetime and the refresh token a long one?**
   The access token is what's checked on every protected request, so a short
   lifetime limits how long a stolen access token stays useful. The refresh
   token is only used to mint new access tokens and is never sent on regular
   API calls, so it's lower-exposure and can safely live longer — trading
   convenience (not forcing re-login constantly) for a controlled blast
   radius.

5. **What would happen if you compared passwords with `===` instead of `bcrypt.compare`?**
   Two problems: first, `===` on plain strings only works if you're comparing
   plain text to plain text — but you store a bcrypt hash, and `===` can't
   "unhash" it, so you'd need to store the raw password (never do that).
   Second, even for hash comparison, naive string comparison can leak timing
   information (it returns as soon as it finds a mismatched character),
   letting an attacker guess a value byte-by-byte via a timing attack.
   `bcrypt.compare` handles both the salt extraction and the comparison in
   constant time.

6. **What's the difference between a Strategy and a Guard in Passport/Nest?**
   A Strategy defines *how* to verify a specific credential (local
   email/password, a JWT access token, a JWT refresh token) and returns the
   identity to attach to `request.user`. A Guard decides, per route, *which*
   strategy (or which extra check, like `RolesGuard`) must run before the
   handler executes, and blocks the request if it fails. Strategies plug into
   guards via `AuthGuard('name')`.

7. **How would you invalidate all sessions for a user (e.g., they reported their account was compromised)?**
   Clear or replace `hashedRefreshToken` for that user — that immediately
   invalidates their ability to get new access tokens via `/auth/refresh`.
   The catch: any access token already issued stays valid until it expires,
   because access tokens aren't checked against the database on every
   request. This is exactly why access tokens should have a short lifetime —
   it bounds how long a "revoked" session can still be used.

8. **What's the difference between authentication and authorization, and where does each appear in this project?**
   Authentication is proving *who* you are — handled by `JwtAccessAuthGuard`
   (validates the JWT and populates `request.user`). Authorization is
   deciding *what* that identity is allowed to do — handled by `RolesGuard`,
   which reads `request.user.role` and compares it against the roles declared
   with `@Roles(...)`. Authentication must run first; authorization depends
   on its result.

9. **Why doesn't the register DTO have a `role` field? What would happen if it did?**
   If `role` were accepted from the request body, anyone could self-register
   as `ADMIN` by just sending `"role": "ADMIN"` — that's a privilege
   escalation vulnerability. Every user must be created as `CUSTOMER` by
   default (enforced by the Prisma schema default), and role changes should
   only happen through a separate, admin-only, protected action (or a seed
   script for the first admin).

10. **If an admin demotes a user from `ADMIN` to `CUSTOMER`, when does that take effect, given that the role is embedded in the JWT?**
    Not immediately — the JWT already issued still carries the old `role`
    claim and remains valid (and usable) until it expires, since nothing
    re-checks the database on every request. The change only takes effect the
    next time the user logs in or refreshes their tokens, when a fresh JWT is
    signed with the current role from the database. This is another reason
    the access token's short lifetime matters: it bounds how long a
    permission change takes to actually apply.
