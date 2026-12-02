import { JwtPayload } from 'jsonwebtoken';

type TAuthUser = JwtPayload & {
  id: string;
  profileId?: string;
  email: string;
  role: 'ADMIN' | 'NORMALUSER' | 'PROVIDER';
};

declare global {
  namespace Express {
    interface Request {
      user: TAuthUser;
    }
  }
}
