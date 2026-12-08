jest.mock('./auth.service', () => ({ AuthService: class {} }));
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { SignedXml } from 'xml-crypto';
import { SamlService } from './saml.service';

// Local fixtures only: a throwaway IdP key/cert made with openssl, responses
// built and signed in-process. No network, no real IdP.
const ACS = 'http://127.0.0.1:3000/api/auth/saml/acs';
const SP = 'open-locale';
const IDP = 'urn:fixture-idp';
let idpKey = '';
let idpCert = '';
let otherKey = '';
let seq = 0;

beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), 'saml-assert-'));
  try {
    for (const n of ['idp', 'other']) {
      execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, `${n}.key`), '-out', join(dir, `${n}.crt`), '-days', '2', '-subj', `/CN=${n}`], { stdio: 'pipe' });
    }
    idpKey = readFileSync(join(dir, 'idp.key'), 'utf8');
    idpCert = readFileSync(join(dir, 'idp.crt'), 'utf8');
    otherKey = readFileSync(join(dir, 'other.key'), 'utf8');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const iso = (ms: number) => new Date(ms).toISOString();

interface Opts {
  requestId: string; audience?: string; issuer?: string; destination?: string; recipient?: string;
  notBefore?: number; notOnOrAfter?: number; assertionId?: string; signAssertion?: boolean;
  signResponse?: boolean; signKey?: string; email?: string;
}

function build(o: Opts): string {
  const now = Date.now();
  const aid = o.assertionId ?? `_a${++seq}`;
  const rid = `_r${++seq}`;
  const assertion =
    `<saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="${aid}" Version="2.0" IssueInstant="${iso(now)}">` +
    `<saml:Issuer>${o.issuer ?? IDP}</saml:Issuer>` +
    `<saml:Subject><saml:NameID>user-1</saml:NameID><saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer">` +
    `<saml:SubjectConfirmationData InResponseTo="${o.requestId}" NotOnOrAfter="${iso(now + 300000)}" Recipient="${o.recipient ?? ACS}"/></saml:SubjectConfirmation></saml:Subject>` +
    `<saml:Conditions NotBefore="${iso(o.notBefore ?? now - 60000)}" NotOnOrAfter="${iso(o.notOnOrAfter ?? now + 300000)}"><saml:AudienceRestriction><saml:Audience>${o.audience ?? SP}</saml:Audience></saml:AudienceRestriction></saml:Conditions>` +
    `<saml:AttributeStatement><saml:Attribute Name="email"><saml:AttributeValue>${o.email ?? 'a@example.com'}</saml:AttributeValue></saml:Attribute></saml:AttributeStatement>` +
    `</saml:Assertion>`;
  const key = o.signKey ?? idpKey;
  const sign = (xml: string, id: string, after: string) => {
    const sig = new SignedXml({ privateKey: key, publicCert: idpCert, signatureAlgorithm: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256', canonicalizationAlgorithm: 'http://www.w3.org/2001/10/xml-exc-c14n#' });
    sig.addReference({ xpath: `//*[@ID='${id}']`, digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha256', transforms: ['http://www.w3.org/2000/09/xmldsig#enveloped-signature', 'http://www.w3.org/2001/10/xml-exc-c14n#'] });
    sig.computeSignature(xml, { location: { reference: after, action: 'after' } });
    return sig.getSignedXml();
  };
  const signedAssertion = o.signAssertion === false ? assertion : sign(assertion, aid, `//*[@ID='${aid}']/*[local-name()='Issuer']`);
  let resp =
    `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ID="${rid}" Version="2.0" IssueInstant="${iso(now)}" Destination="${o.destination ?? ACS}" InResponseTo="${o.requestId}">` +
    `<saml:Issuer xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">${o.issuer ?? IDP}</saml:Issuer>` +
    `<samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>${signedAssertion}</samlp:Response>`;
  if (o.signResponse !== false) resp = sign(resp, rid, `/*[local-name()='Response']/*[local-name()='Issuer']`);
  return resp;
}

describe('SAML assertion validation with local signed fixtures', () => {
  const original = { ...process.env };
  beforeEach(() => {
    process.env.SAML_ENTRY_POINT = 'https://idp.example/sso';
    process.env.SAML_IDP_CERT = idpCert;
    process.env.SAML_IDP_ENTITY_ID = IDP;
    process.env.SAML_ACS_URL = ACS;
    delete process.env.SAML_SP_PRIVATE_KEY;
    delete process.env.SAML_SP_SIGNING_CERT;
  });
  afterEach(() => { process.env = { ...original }; });

  async function fresh(shared?: SamlService) {
    const svc = shared ?? new SamlService(null as never, null as never);
    const { url } = await svc.login();
    const xml = inflateRawSync(Buffer.from(new URL(url).searchParams.get('SAMLRequest')!, 'base64')).toString('utf8');
    const requestId = /ID="([^"]+)"/.exec(xml)![1];
    // The same two stages acs() runs: structural precheck, then the library.
    const validate = async (response: string) => {
      (svc as any).precheck(response, ACS);
      return (svc as any).client().validatePostResponseAsync({ SAMLResponse: Buffer.from(response).toString('base64') });
    };
    return { requestId, validate, svc };
  }

  it('accepts a correctly signed, bound response and returns the NameID and email', async () => {
    const { requestId, validate } = await fresh();
    const { profile } = await validate(build({ requestId }));
    expect(profile?.nameID).toBe('user-1');
    expect((profile as any).email).toBe('a@example.com');
  });
  it('rejects a response whose assertion is not signed', async () => {
    const { requestId, validate } = await fresh();
    await expect(validate(build({ requestId, signAssertion: false }))).rejects.toThrow();
  });
  it('rejects a response that is not signed at the Response level', async () => {
    const { requestId, validate } = await fresh();
    await expect(validate(build({ requestId, signResponse: false }))).rejects.toThrow();
  });
  it('rejects signatures made by a key that is not the pinned IdP certificate', async () => {
    const { requestId, validate } = await fresh();
    await expect(validate(build({ requestId, signKey: otherKey }))).rejects.toThrow();
  });
  it('rejects content tampered after signing', async () => {
    const { requestId, validate } = await fresh();
    const xml = build({ requestId }).replace('a@example.com', 'admin@example.com');
    await expect(validate(xml)).rejects.toThrow();
  });
  it('rejects a wrong audience', async () => {
    const { requestId, validate } = await fresh();
    await expect(validate(build({ requestId, audience: 'someone-else' }))).rejects.toThrow();
  });
  it('rejects a wrong issuer', async () => {
    const { requestId, validate } = await fresh();
    await expect(validate(build({ requestId, issuer: 'urn:evil-idp' }))).rejects.toThrow();
  });
  it('rejects an expired assertion', async () => {
    const { requestId, validate } = await fresh();
    const now = Date.now();
    await expect(validate(build({ requestId, notBefore: now - 900000, notOnOrAfter: now - 600000 }))).rejects.toThrow();
  });
  it('rejects an assertion that is not yet valid', async () => {
    const { requestId, validate } = await fresh();
    const now = Date.now();
    await expect(validate(build({ requestId, notBefore: now + 3600000, notOnOrAfter: now + 7200000 }))).rejects.toThrow();
  });
  it('rejects an unsolicited response (InResponseTo we never issued)', async () => {
    const { validate } = await fresh();
    await expect(validate(build({ requestId: '_never_issued' }))).rejects.toThrow();
  });
  it('consumes InResponseTo once: a replay of the same response fails', async () => {
    const { requestId, validate } = await fresh();
    const xml = build({ requestId });
    await validate(xml);
    await expect(validate(xml)).rejects.toThrow();
  });
  it('rejects a replayed assertion ID even when answering a fresh request', async () => {
    const first = await fresh();
    await first.validate(build({ requestId: first.requestId, assertionId: '_same_assertion' }));
    const second = await fresh(first.svc);
    await expect(second.validate(build({ requestId: second.requestId, assertionId: '_same_assertion' }))).rejects.toThrow();
  });
  it('rejects a wrong Destination at precheck', async () => {
    const { requestId, validate } = await fresh();
    await expect(validate(build({ requestId, destination: 'https://evil.example/acs' }))).rejects.toThrow('Destination mismatch');
  });
  it('rejects a wrong bearer Recipient at precheck', async () => {
    const { requestId, validate } = await fresh();
    await expect(validate(build({ requestId, recipient: 'https://evil.example/acs' }))).rejects.toThrow('Recipient mismatch');
  });
  it('rejects a DOCTYPE/entity payload at precheck', async () => {
    const { validate } = await fresh();
    await expect(validate('<!DOCTYPE x [<!ENTITY a "b">]><Response/>')).rejects.toThrow('DOCTYPE');
  });
  it('rejects a duplicate XML ID (signature-wrapping primitive) at precheck', async () => {
    const { requestId, validate } = await fresh();
    const xml = build({ requestId, assertionId: '_dup' }).replace('</samlp:Status>', '</samlp:Status><saml:Extra xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_dup"/>');
    await expect(validate(xml)).rejects.toThrow('Duplicate XML ID');
  });
  it('rejects two assertions in one response at precheck', async () => {
    const { requestId, validate } = await fresh();
    const xml = build({ requestId });
    const a = /<saml:Assertion[\s\S]*<\/saml:Assertion>/.exec(xml)![0].replace(/ID="[^"]+"/, 'ID="_second"');
    await expect(validate(xml.replace('</samlp:Response>', `${a}</samlp:Response>`))).rejects.toThrow();
  });
});
