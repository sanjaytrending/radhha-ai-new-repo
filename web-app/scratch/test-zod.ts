import { z } from 'zod';

const schema = z.string().uuid();
const id = 'cc000000-1111-0000-0000-000000000080';
console.log('Testing ID:', id);
console.log('Safe parse result:', schema.safeParse(id));
