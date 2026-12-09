// Генерирует bcrypt-хэш пароля админки для переменной ADMIN_PASSWORD_HASH.
//   npm run hash-password -- "мой-длинный-пароль"
import bcrypt from 'bcryptjs';

const password = process.argv[2];
if (!password || password.length < 10) {
  console.error('Укажите пароль не короче 10 символов: npm run hash-password -- "пароль"');
  process.exit(1);
}
const hash = await bcrypt.hash(password, 12);
console.log('\nADMIN_PASSWORD_HASH=' + hash);
console.log('\nВ .env хэш берите в одинарные кавычки: символы $ иначе могут потеряться.');
