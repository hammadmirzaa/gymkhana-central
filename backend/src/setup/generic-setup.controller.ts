import { Controller } from '@nestjs/common';
import { EntityRepo } from '../entities/entity-repo.js';
import { RightFor } from '../auth/auth.decorators.js';
import { BaseCrud } from './base-crud.js';

// The four screens the old API built on its generic CRUD controller (same routes and answers).

@RightFor('HALL')
@Controller('api/Halls')
export class HallsController extends BaseCrud {
  protected entity = 'hotel.Hall';
  constructor(protected repo: EntityRepo) { super(); }
}

@RightFor('TABLE')
@Controller('api/TableNos')
export class TableNosController extends BaseCrud {
  protected entity = 'hotel.TableNo';
  constructor(protected repo: EntityRepo) { super(); }
}

@RightFor('DEPARTMENT')
@Controller('api/Departments')
export class DepartmentsController extends BaseCrud {
  protected entity = 'store.Department';
  constructor(protected repo: EntityRepo) { super(); }
}

@RightFor('SETTINGS')
@Controller('api/DClossingsController')
export class DClosingsController extends BaseCrud {
  protected entity = 'hotel.Dclossing';
  constructor(protected repo: EntityRepo) { super(); }
}
