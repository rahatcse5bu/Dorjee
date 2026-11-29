import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { isValidObjectId, Model } from "mongoose";
import { User, UserDocument } from "./schemas/user.schema";

const PUBLIC_FIELDS = "-passwordHash";

export type SessionUser = {
  _id: unknown;
  role: User["role"];
  shopId?: string | null;
  active?: boolean;
  tokenVersion?: number;
  name?: string;
  email: string;
};

// Every signed-in request checks its account. A short cache keeps bursts of
// requests off the database; changes made through this service clear it at once,
// and other server instances pick them up within this time.
const SESSION_CACHE_MS = 30_000;
const sessionCache = new Map<string, { at: number; user: SessionUser | null }>();

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private readonly userModel: Model<UserDocument>) {}

  create(
    payload: Pick<User, "email" | "passwordHash" | "role" | "shopId"> &
      Partial<Pick<User, "name" | "phone">>,
  ) {
    return this.userModel.create(payload);
  }

  findByEmail(email: string) {
    return this.userModel.findOne({ email: email.toLowerCase() }).lean();
  }

  findById(id: string) {
    return this.userModel.findById(id).lean();
  }

  /** What a signed-in request needs to know about its user, read fresh from the database. */
  async findSessionUser(id: string): Promise<SessionUser | null> {
    if (!isValidObjectId(id)) return null;
    const hit = sessionCache.get(id);
    if (hit && Date.now() - hit.at < SESSION_CACHE_MS) return hit.user;
    const user = (await this.userModel.findById(id).select("role shopId active tokenVersion name email").lean()) as SessionUser | null;
    if (sessionCache.size > 5000) sessionCache.clear();
    sessionCache.set(id, { at: Date.now(), user });
    return user;
  }

  findOneByRole(role: User["role"]) {
    return this.userModel.findOne({ role }).lean();
  }

  listByShop(shopId: string) {
    return this.userModel.find({ shopId }).select(PUBLIC_FIELDS).sort({ createdAt: 1 }).lean();
  }

  findInShop(shopId: string, userId: string) {
    if (!isValidObjectId(userId)) return null;
    return this.userModel.findOne({ _id: userId, shopId }).select(PUBLIC_FIELDS).lean();
  }

  updateInShop(
    shopId: string,
    userId: string,
    payload: Partial<Pick<User, "name" | "phone" | "role" | "active" | "passwordHash">>,
  ) {
    // A new password or a disabled account ends the user's existing sessions.
    const endSessions = !!payload.passwordHash || payload.active === false;
    sessionCache.delete(userId);
    return this.userModel
      .findOneAndUpdate(
        { _id: userId, shopId },
        { $set: payload, ...(endSessions ? { $inc: { tokenVersion: 1 } } : {}) },
        { new: true },
      )
      .select(PUBLIC_FIELDS)
      .lean();
  }

  removeFromShop(shopId: string, userId: string) {
    sessionCache.delete(userId);
    return this.userModel.findOneAndDelete({ _id: userId, shopId }).lean();
  }
}
