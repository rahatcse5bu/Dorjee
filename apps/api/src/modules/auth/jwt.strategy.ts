import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { AuthUser } from "../common/auth-user";
import { UsersService } from "../users/users.service";

interface TokenPayload extends AuthUser {
  tv?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly usersService: UsersService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_ACCESS_SECRET ?? "change_me_access",
    });
  }

  /** The account must still exist, be active, and not have been signed out everywhere. */
  async validate(payload: TokenPayload): Promise<AuthUser> {
    const user = await this.usersService.findSessionUser(payload.sub);
    if (!user || user.active === false || (user.tokenVersion ?? 0) !== (payload.tv ?? 0)) {
      throw new UnauthorizedException("Please sign in again");
    }
    // Role and shop come from the account, so a role change applies at once.
    return { sub: payload.sub, role: user.role, shopId: user.shopId ?? undefined };
  }
}
