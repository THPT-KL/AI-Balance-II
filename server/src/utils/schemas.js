import { z } from 'zod';
import { cleanLine, cleanMultiline } from './text.js';

export const displayName = z
  .string({ error: 'Hãy nhập tên hiển thị.' })
  .transform(cleanLine)
  .pipe(
    z.string()
      .min(2, 'Tên hiển thị cần từ 2 đến 30 ký tự.')
      .max(30, 'Tên hiển thị cần từ 2 đến 30 ký tự.')
      .regex(/^[\p{L}\p{M}\p{N} ._'-]+$/u, 'Tên chỉ gồm chữ, số, khoảng trắng và các ký tự . _ - \''),
  );

export const classId = z.string({ error: 'Hãy chọn lớp.' }).regex(/^1[012]A\d{1,2}$/, 'Lớp không hợp lệ.');

export const shortText = (min, max, label) =>
  z.string({ error: `Hãy nhập ${label}.` })
    .transform(cleanLine)
    .pipe(z.string().min(min, `${label} cần ít nhất ${min} ký tự.`).max(max, `${label} tối đa ${max} ký tự.`));

export const longText = (min, max, label) =>
  z.string({ error: `Hãy nhập ${label}.` })
    .transform(cleanMultiline)
    .pipe(z.string().min(min, `${label} cần ít nhất ${min} ký tự.`).max(max, `${label} tối đa ${max} ký tự.`));

export const optionalNote = (max, label) =>
  z.string().transform(cleanMultiline).pipe(z.string().max(max, `${label} tối đa ${max} ký tự.`)).optional().nullable();

export function parse(schema, data) {
  return schema.parse(data ?? {});
}
