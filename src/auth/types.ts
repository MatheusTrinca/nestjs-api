import { Role } from 'generated/prisma/enums';

export interface RequestWithUser {
  user: { id: string; email: string; role: Role };
}
