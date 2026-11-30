import { Type } from "class-transformer";
import {
  IsArray,
  IsDateString,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { FABRIC_SOURCES, MEASUREMENT_TYPES, ORDER_PRIORITIES, ORDER_STATUSES } from "../schemas/order.schema";

class UpdateOrderItemDto {
  @IsOptional()
  @IsString()
  clothType?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @IsObject()
  measurements?: Record<string, string | number | boolean>;

  @IsOptional()
  @IsIn(FABRIC_SOURCES)
  fabricSource?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  fabric?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  color?: string;

  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/)
  colorHex?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  styleNotes?: string;

  // Price split: making charge (mojuri) and fabric price, each per piece.
  // When either is sent, the item's price is their sum.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  makingCharge?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  fabricPrice?: number;

  // Fabric bought by length, e.g. 3 yards at ৳250: then fabricPrice = fabricQty × fabricRate.
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  fabricQty?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  fabricRate?: number;

  @IsOptional()
  @IsIn(MEASUREMENT_TYPES)
  measurementType?: string;
}

export class UpdateOrderDto {
  @IsOptional()
  @IsIn(ORDER_PRIORITIES)
  priority?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateOrderItemDto)
  orderItems?: UpdateOrderItemDto[];

  @IsOptional()
  @IsString()
  clothType?: string;

  @IsOptional()
  @IsObject()
  measurements?: Record<string, string | number | boolean>;

  @IsOptional()
  @IsIn(ORDER_STATUSES)
  status?: string;

  @IsOptional()
  @IsNumber()
  amount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discount?: number;

  // null clears the delivery date.
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsDateString()
  deliveryDate?: string | null;

  // null unassigns the order.
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  assignedTo?: string | null;

  @IsOptional()
  @IsString()
  notes?: string;
}
