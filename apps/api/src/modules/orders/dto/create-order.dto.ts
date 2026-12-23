import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { FABRIC_SOURCES, MEASUREMENT_TYPES, ORDER_PRIORITIES, ORDER_STATUSES, PAYMENT_METHODS } from "../schemas/order.schema";

class CreateOrderItemDto {
  @IsString()
  @IsNotEmpty()
  clothType!: string;

  @IsNumber()
  @Min(0)
  price!: number;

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

export class CreateOrderDto {
  // Typed by the shop when it numbers orders itself; otherwise ignored.
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999_999_999)
  orderNo?: number;

  @IsOptional()
  @IsIn(ORDER_PRIORITIES)
  priority?: string;

  @IsString()
  @IsNotEmpty()
  customerId!: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  orderItems?: CreateOrderItemDto[];

  @IsString()
  @IsNotEmpty()
  clothType!: string;

  @IsOptional()
  @IsObject()
  measurements?: Record<string, string | number | boolean>;

  @IsOptional()
  @IsIn(ORDER_STATUSES)
  status?: string;

  @IsNumber()
  amount!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  advance?: number;

  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  advanceMethod?: string;

  @IsOptional()
  @IsDateString()
  deliveryDate?: string;

  @IsOptional()
  @IsString()
  assignedTo?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
