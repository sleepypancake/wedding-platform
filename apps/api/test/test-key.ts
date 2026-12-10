// Ключ шифрования ссылок для тестов и e2e: общеизвестный, нужен только для wedding_test.
// Не равен ключу для разработки, поэтому API с ним стартует и при COOKIE_SECURE=true.
export const TEST_INVITATION_TOKEN_KEY = 'dGVzdC1pbnZpdGF0aW9uLWtleS0wMTIzNDU2Nzg5YWI=';

// То же для подписи ссылок на файлы и отметок доступа к альбомам (MEDIA_URL_KEY)
export const TEST_MEDIA_URL_KEY = 'dGVzdC1tZWRpYS1rZXktMDEyMzQ1Njc4OWFiY2RlZmc=';

// Общий секрет API и сайта для просьбы обновиться (SITE_REVALIDATE_SECRET), только для тестов
export const TEST_SITE_REVALIDATE_SECRET = 'test-site-revalidate-secret-0123456789';
