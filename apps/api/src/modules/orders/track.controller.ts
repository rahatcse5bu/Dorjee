import { Controller, Get, Param } from "@nestjs/common";
import { OrdersService } from "./orders.service";

/**
 * Public, read-only order status for the QR on the customer's memo. No sign-in:
 * the long random code in the link is the key.
 */
@Controller("track")
export class TrackController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get(":token")
  status(@Param("token") token: string) {
    return this.ordersService.publicStatus(token);
  }
}
