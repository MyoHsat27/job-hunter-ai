import { Controller, Get, Param } from '@nestjs/common';
import { UsersService } from '../services/users.service';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get(':email')
  @ApiOperation({ summary: 'Get user by email' })
  @ApiResponse({ status: 200, description: 'Return the user.' })
  findOne(@Param('email') email: string) {
    return this.usersService.findOne(email);
  }
}
