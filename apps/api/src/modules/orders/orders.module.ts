import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { NotificationsModule } from "../notifications/notifications.module";
import { UsersModule } from "../users/users.module";
import { OrderCounter, OrderCounterSchema } from "./schemas/order-counter.schema";
import { Order, OrderSchema } from "./schemas/order.schema";
import { Customer, CustomerSchema } from "../customers/schemas/customer.schema";
import { Shop, ShopSchema } from "../shops/schemas/shop.schema";
import { TrackController } from "./track.controller";
import { OrdersController } from "./orders.controller";
import { OrdersService } from "./orders.service";

@Module({
  imports: [
    UsersModule,
    NotificationsModule,
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      { name: OrderCounter.name, schema: OrderCounterSchema },
      { name: Shop.name, schema: ShopSchema },
      { name: Customer.name, schema: CustomerSchema },
    ]),
  ],
  controllers: [OrdersController, TrackController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
