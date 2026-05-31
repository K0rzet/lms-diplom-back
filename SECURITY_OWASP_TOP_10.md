# Соответствие OWASP Top 10

Проект "ФокусУма" использует OWASP Top 10 как контрольный список для защиты REST API, пользовательских данных и загружаемых материалов.

| Категория OWASP Top 10 | Реализованные меры |
| --- | --- |
| A01 Broken Access Control | JWT Guard для закрытых маршрутов, RolesGuard для ролей TEACHER/ADMIN, проверки владельца курса и вложений на уровне сервисов. |
| A02 Cryptographic Failures | Пароли хэшируются через bcrypt, JWT_SECRET обязателен и не может быть дефолтным, токены имеют срок действия. |
| A03 Injection | Prisma ORM и параметризованные raw-запросы, глобальная DTO-валидация с whitelist и запретом лишних полей. |
| A04 Insecure Design | Разделение модулей, ролевая модель, allow-list CORS, отдельная модель embed-доступа с API-ключами и HMAC-подписью. |
| A05 Security Misconfiguration | Helmet, CSP, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, запрет выдачи cookies из API. |
| A06 Vulnerable and Outdated Components | Зависимости фиксируются lock-файлом, аудит npm выполняется как отдельный контроль перед выпуском. |
| A07 Identification and Authentication Failures | JWT Bearer, проверка срока действия токена, bcrypt для паролей, единый профиль пользователя через /auth/profile. |
| A08 Software and Data Integrity Failures | Ограничение CORS, allow-list доменов для embed, запрет произвольных имен файлов при загрузке. |
| A09 Security Logging and Monitoring Failures | Ошибки валидации нормализованы; для промышленного контура требуется подключение централизованных логов. |
| A10 Server-Side Request Forgery | Нет пользовательских URL для серверных запросов; внешние AI endpoint и заголовки задаются только через конфигурацию сервера. |

Дополнительные меры:

- Swagger доступен по `/api/docs` и отражает фактический REST-интерфейс.
- Глобальный rate limit: `THROTTLE_LIMIT` запросов за `THROTTLE_TTL_MS`.
- Загрузка файлов ограничена по MIME-типам и размеру; SVG исключен из изображений как XSS-риск.
- Статические uploads отдаются без index listing.
