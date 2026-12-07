import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { config } from './config.js';
import { DbModule } from './database/db.module.js';
import { AuditModule } from './common/audit.service.js';
import { DotNetJsonInterceptor } from './common/dotnet-json.interceptor.js';
import { JwtAuthGuard, RightsGuard } from './auth/guards.js';
import { PermissionService } from './auth/permission.service.js';
import { AuthController } from './auth/auth.controller.js';
import { RolesController } from './roles/roles.controller.js';
import { RightsController } from './rights/rights.controller.js';
import { UserRoleRightsController } from './user-role-rights/user-role-rights.controller.js';
import { FinalBillController } from './billing/final-bill.controller.js';
import { TabAccountController, TabMemberShipTypeController, TabFoodOrderingController, TabCancelOrderController } from './tablet/tablet.controller.js';
import { TabBillingController } from './tablet/tab-billing.controller.js';
import { FoodOrderingController, KitchenController, CartController, FoodBillsController } from './tablet/mobile-food.controller.js';
import { ReservationsController } from './tablet/reservations.controller.js';
import { FacilityAttendanceController, FacilityBookingController } from './tablet/facility-app.controller.js';
import { AccountController, NotificationController, MemberLedgerController, EpoolController } from './tablet/member-app.controller.js';
import { GameDashboardController, RoomsDashboardController } from './tablet/dashboards.controller.js';
import { FileResolver } from './common/file-resolver.js';
import { HealthController } from './health.controller.js';
import { EntityRepo } from './entities/entity-repo.js';
import { HallsController, TableNosController, DepartmentsController, DClosingsController } from './setup/generic-setup.controller.js';
import { ManageBanksController, MemberTypesController, ProfessionsController, ApplicationTypesController, CancelReasonsController, AffiliatedClubsController } from './setup/admin-setup.controller.js';
import { FacilitiesController, FacilityDetailsController, McatesController, ItemsController, GeneralStoreItemsController } from './setup/menu-facility.controller.js';
import { RegisterMembersController } from './members/members.controller.js';
import { MemberRegistrationController } from './members/registration.controller.js';
import { DiscountCardsController } from './members/discount-cards.controller.js';
import { IntroductoryLetterController } from './members/introductory-letter.controller.js';
import { FileUploadController } from './members/file-upload.controller.js';
import { MemberDashboardController } from './members/member-dashboard.controller.js';
import { BillReceivedController, PartialBillReceivedController } from './billing/payments.controller.js';
import { CreditNoteController, InvoiceController, BillProcessController, PaymentSlipsController } from './billing/documents.controller.js';
import { FacilityChargeController } from './billing/facility-charge.controller.js';
import { FinalBillExtrasController } from './billing/final-bill-extras.controller.js';

import { ReceptionController } from './billing/reception.controller.js';

@Module({
  imports: [
    DbModule,
    AuditModule,
    JwtModule.register({ global: true, secret: config.jwt.secret, signOptions: { expiresIn: config.jwt.expiresIn as any } }),
  ],
  controllers: [
    HealthController, AuthController, RolesController, RightsController, UserRoleRightsController, FinalBillController,
    // Day 3: master setup and directories
    HallsController, TableNosController, DepartmentsController, DClosingsController,
    ManageBanksController, MemberTypesController, ProfessionsController, ApplicationTypesController, CancelReasonsController, AffiliatedClubsController,
    FacilitiesController, FacilityDetailsController, McatesController, ItemsController, GeneralStoreItemsController,
    RegisterMembersController, MemberRegistrationController, DiscountCardsController, IntroductoryLetterController, FileUploadController, MemberDashboardController,
    // Day 5: billing, payments, ledgers
    BillReceivedController, PartialBillReceivedController, CreditNoteController, InvoiceController, BillProcessController, PaymentSlipsController, FacilityChargeController, FinalBillExtrasController, ReceptionController,
    // Day 6: restaurant tablet and app calls
    TabAccountController, TabMemberShipTypeController, TabFoodOrderingController, TabCancelOrderController, TabBillingController,
    FoodOrderingController, KitchenController, CartController, FoodBillsController, ReservationsController, FacilityAttendanceController, FacilityBookingController,
    AccountController, NotificationController, MemberLedgerController, EpoolController,
    GameDashboardController, RoomsDashboardController,
  ],
  providers: [
    PermissionService,
    EntityRepo,
    FileResolver,
    // Order matters: first prove who you are, then check you are allowed to do this.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RightsGuard },
    { provide: APP_INTERCEPTOR, useClass: DotNetJsonInterceptor },
  ],
})
export class AppModule {}
