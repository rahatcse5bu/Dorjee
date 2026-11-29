import { UserRole } from "@dorjee/types";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ required: true })
  passwordHash!: string;

  @Prop({ required: true })
  role!: UserRole;

  @Prop({ type: String, default: null })
  shopId?: string | null;

  @Prop({ trim: true })
  name?: string;

  @Prop({ trim: true })
  phone?: string;

  // Disabled accounts cannot log in.
  @Prop({ default: true })
  active?: boolean;

  // Part of every sign-in token; bumped to sign the user out everywhere
  // (password reset, account disabled).
  @Prop({ default: 0 })
  tokenVersion?: number;
}

export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ shopId: 1, createdAt: -1 });
