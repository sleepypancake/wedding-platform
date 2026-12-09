// Ключ шифрования ссылок для тестов и e2e: общеизвестный, нужен только для wedding_test.
// Не равен ключу для разработки, поэтому API с ним стартует и при COOKIE_SECURE=true.
export const TEST_INVITATION_TOKEN_KEY = 'dGVzdC1pbnZpdGF0aW9uLWtleS0wMTIzNDU2Nzg5YWI=';

// То же для подписи ссылок на файлы и отметок доступа к альбомам (MEDIA_URL_KEY)
export const TEST_MEDIA_URL_KEY = 'dGVzdC1tZWRpYS1rZXktMDEyMzQ1Njc4OWFiY2RlZmc=';
