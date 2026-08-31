import { NextResponse } from 'next/server';

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
};

export function jsonWithCors(data: unknown, init?: ResponseInit) {
    return NextResponse.json(data, {
        ...init,
        headers: { ...CORS_HEADERS, ...(init?.headers || {}) },
    });
}

export function optionsResponse() {
    return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}
