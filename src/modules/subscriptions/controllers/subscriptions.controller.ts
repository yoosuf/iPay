import { Controller, Post, Get, Param, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { SubscriptionsService, CreateSubscriptionDto } from '../subscriptions.service';

@ApiTags('Subscriptions & Recurring Billing')
@Controller('api/v1/subscriptions')
export class SubscriptionsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create Recurring Subscription',
    description: 'Registers a customer for a recurring subscription plan with tokenized payment method and automated dunning.',
  })
  async createSubscription(@Body() dto: CreateSubscriptionDto) {
    const sub = await this.subscriptionsService.createSubscription(dto);
    return {
      success: true,
      data: sub,
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get Subscription Details & Next Billing Date' })
  async getSubscription(@Param('id') id: string) {
    const sub = await this.subscriptionsService.getSubscription(id);
    return {
      success: true,
      data: sub,
    };
  }

  @Post(':id/bill-now')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Manually Trigger Subscription Renewal' })
  async billNow(@Param('id') id: string) {
    const result = await this.subscriptionsService.triggerBillingCycle(id);
    return {
      success: true,
      data: result,
    };
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel Subscription' })
  async cancelSubscription(@Param('id') id: string) {
    const sub = await this.subscriptionsService.cancelSubscription(id);
    return {
      success: true,
      data: sub,
    };
  }
}
