-- Test database used by `php artisan test` (phpunit.xml uses DB_DATABASE=flowcash_test)
CREATE DATABASE IF NOT EXISTS flowcash_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON flowcash_test.* TO 'flowcash'@'%';
FLUSH PRIVILEGES;
