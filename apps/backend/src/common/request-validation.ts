import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

type ClassType<T extends object = object> = new () => T;

export const requiredString = (): PropertyDecorator =>
  applyDecorators(IsString(), IsNotEmpty());

export const optionalString = (): PropertyDecorator =>
  applyDecorators(IsOptional(), IsString());

export const optionalStringArray = (): PropertyDecorator =>
  applyDecorators(IsOptional(), IsArray(), IsString({ each: true }));

export const requiredBoolean = (): PropertyDecorator => applyDecorators(IsBoolean());

export const optionalBoolean = (): PropertyDecorator =>
  applyDecorators(IsOptional(), IsBoolean());

export const requiredOneOf = (values: readonly string[]): PropertyDecorator =>
  applyDecorators(IsString(), IsIn(values));

export const requiredNested = <T extends object>(
  classType: ClassType<T>,
): PropertyDecorator => applyDecorators(ValidateNested(), Type(() => classType));

export const optionalNested = <T extends object>(
  classType: ClassType<T>,
): PropertyDecorator =>
  applyDecorators(IsOptional(), ValidateNested(), Type(() => classType));

export const requiredNestedArray = <T extends object>(
  classType: ClassType<T>,
): PropertyDecorator =>
  applyDecorators(IsArray(), ValidateNested({ each: true }), Type(() => classType));

export const optionalNestedArray = <T extends object>(
  classType: ClassType<T>,
): PropertyDecorator =>
  applyDecorators(
    IsOptional(),
    IsArray(),
    ValidateNested({ each: true }),
    Type(() => classType),
  );
