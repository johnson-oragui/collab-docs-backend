import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class MagicLinkRequestDto {
  @ApiProperty({
    example: 'johnson@email.com',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  @IsEmail(undefined, { message: 'Enter a valid email' })
  declare email: string;
}
