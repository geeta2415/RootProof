const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { EventEmitter } = require('node:events');

function installMockModule(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const mocked = new Module(resolved, module);
  mocked.filename = resolved;
  mocked.loaded = true;
  mocked.exports = exports;
  require.cache[resolved] = mocked;
  return resolved;
}

function loadCancelService(pool) {
  const dbPath = installMockModule('../db', pool);
  const servicePath = require.resolve('../services/cancel');
  delete require.cache[servicePath];
  const service = require('../services/cancel');
  return {
    service,
    restore() {
      delete require.cache[servicePath];
      delete require.cache[dbPath];
    },
  };
}

function loadCertificateService(pool, uploader) {
  const dbPath = installMockModule('../db', pool);
  const uploadPath = installMockModule('../services/upload', {
    uploadToCloudinary: uploader,
  });
  const servicePath = require.resolve('../services/certificate');
  delete require.cache[servicePath];
  const originalLoad = Module._load;
  class FakePDFDocument extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.renderedText = [];
      FakePDFDocument.latest = this;
    }
    font() { return this; }
    fontSize() { return this; }
    fillColor() { return this; }
    moveDown() { return this; }
    text(value) { this.renderedText.push(String(value)); return this; }
    end() {
      queueMicrotask(() => {
        this.emit('data', Buffer.from('%PDF-test certificate bytes'));
        this.emit('end');
      });
    }
  }
  let service;
  Module._load = function (request, parent, isMain) {
    if (request === 'pdfkit') return FakePDFDocument;
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    service = require('../services/certificate');
  } finally {
    Module._load = originalLoad;
  }
  return {
    service,
    get renderedDocument() { return FakePDFDocument.latest; },
    restore() {
      delete require.cache[servicePath];
      delete require.cache[uploadPath];
      delete require.cache[dbPath];
    },
  };
}

function cancellationClient({ status = 'pending', purchaseFound = true, projectFound = true } = {}) {
  const calls = [];
  const client = {
    async query(sql, params) {
      const normalized = sql.replace(/\s+/g, ' ').trim().toLowerCase();
      calls.push({ sql: normalized, params });
      if (normalized.startsWith('select id, project_id, units_purchased, status')) {
        return { rows: purchaseFound ? [{ id: 'purchase-1', project_id: 'project-1', units_purchased: 2, status }] : [] };
      }
      if (normalized.startsWith('select id from offset_projects')) {
        return { rows: projectFound ? [{ id: 'project-1' }] : [] };
      }
      return { rows: [] };
    },
    release() { calls.push({ sql: 'release', params: [] }); },
  };
  return { client, calls };
}

test('cancelPurchase returns units and leaves a supplied transaction to its caller', async () => {
  const { client, calls } = cancellationClient();
  const { service, restore } = loadCancelService({ connect: async () => { throw new Error('must not connect'); } });
  try {
    const result = await service.cancelPurchase('purchase-1', client);
    assert.deepEqual(result, { purchaseId: 'purchase-1', unitsReturned: 2 });
    assert.ok(calls.some(({ sql }) => sql.startsWith('update offset_projects')));
    assert.ok(calls.some(({ sql }) => sql.startsWith('update purchase_records')));
    assert.equal(calls.some(({ sql }) => ['begin', 'commit', 'rollback', 'release'].includes(sql)), false);
  } finally {
    restore();
  }
});

for (const status of ['cancelled', 'certified']) {
  test(`cancelPurchase refuses a ${status} purchase without changing rows`, async () => {
    const { client, calls } = cancellationClient({ status });
    const { service, restore } = loadCancelService({ connect: async () => { throw new Error('must not connect'); } });
    try {
      await assert.rejects(service.cancelPurchase('purchase-1', client), (error) => {
        assert.equal(error.statusCode, 409);
        return true;
      });
      assert.equal(calls.some(({ sql }) => sql.startsWith('update ')), false);
      assert.equal(calls.some(({ sql }) => ['begin', 'commit', 'rollback', 'release'].includes(sql)), false);
    } finally {
      restore();
    }
  });
}

test('cancelPurchase reports a missing purchase', async () => {
  const { client } = cancellationClient({ purchaseFound: false });
  const { service, restore } = loadCancelService({ connect: async () => { throw new Error('must not connect'); } });
  try {
    await assert.rejects(service.cancelPurchase('missing', client), (error) => error.statusCode === 404);
  } finally {
    restore();
  }
});

test('cancelPurchase manages and commits its own transaction when no client is supplied', async () => {
  const { client, calls } = cancellationClient();
  const { service, restore } = loadCancelService({ connect: async () => client });
  try {
    const result = await service.cancelPurchase('purchase-1');
    assert.equal(result.unitsReturned, 2);
    assert.deepEqual(calls.filter(({ sql }) => ['begin', 'commit', 'rollback', 'release'].includes(sql)).map(({ sql }) => sql), ['begin', 'commit', 'release']);
  } finally {
    restore();
  }
});

test('generateCertificate uploads a PDF for an approved purchase without changing purchase status', async () => {
  let uploadArgs;
  const queries = [];
  const pool = {
    async query(sql, params) {
      queries.push({ sql: sql.replace(/\s+/g, ' ').trim().toLowerCase(), params });
      return { rows: [{
        id: '12345678-1234-4234-8234-123456789abc',
        purchase_date: '2026-11-29T00:00:00.000Z',
        units_purchased: 2,
        status: 'verified',
        project_title: 'Test woodland',
        location: 'Karachi',
        unit_label: 'trees',
        business_name: 'Demo business',
      }] };
    },
  };
  const certificate = loadCertificateService(pool, async (buffer, contentType) => {
    uploadArgs = { buffer, contentType };
    return 'https://files.example.test/certificate.pdf';
  });
  const { service, restore } = certificate;
  try {
    const url = await service.generateCertificate('purchase-1');
    assert.equal(url, 'https://files.example.test/certificate.pdf');
    assert.equal(uploadArgs.contentType, 'application/pdf');
    assert.equal(uploadArgs.buffer.subarray(0, 4).toString(), '%PDF');
    assert.equal(queries.length, 1);
    assert.match(queries[0].sql, /^select /);
    assert.ok(certificate.renderedDocument.renderedText.includes('Demo business'));
    assert.ok(certificate.renderedDocument.renderedText.includes('Test woodland'));
    assert.ok(certificate.renderedDocument.renderedText.includes('Location: Karachi'));
    assert.ok(certificate.renderedDocument.renderedText.includes('2 trees'));
  } finally {
    restore();
  }
});

test('generateCertificate refuses a purchase before approval', async () => {
  let uploadCalled = false;
  const { service, restore } = loadCertificateService({
    query: async () => ({ rows: [{ id: 'purchase-1', status: 'pending' }] }),
  }, async () => { uploadCalled = true; return 'https://files.example.test/never.pdf'; });
  try {
    await assert.rejects(service.generateCertificate('purchase-1'), (error) => error.statusCode === 409);
    assert.equal(uploadCalled, false);
  } finally {
    restore();
  }
});

test('generateCertificate reports an unknown purchase', async () => {
  const { service, restore } = loadCertificateService({
    query: async () => ({ rows: [] }),
  }, async () => 'https://files.example.test/never.pdf');
  try {
    await assert.rejects(service.generateCertificate('missing'), (error) => error.statusCode === 404);
  } finally {
    restore();
  }
});
