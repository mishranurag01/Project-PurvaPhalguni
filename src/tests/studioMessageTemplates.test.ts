import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderStudioTemplate, whatsappClickToChat } from '../services/studio/messageTemplates';

describe('Studio manual WhatsApp templates', () => {
  it('substitutes only supported variables', () => {
    assert.equal(renderStudioTemplate('Hi {{name}} {{unknown}}', {name:'A',service:'S',reference:'R',date:'D',time:'T'}), 'Hi A {{unknown}}');
  });
  it('encodes messages without sending', () => {
    assert.equal(whatsappClickToChat('+91 98765 43210', 'Hello & welcome'), 'https://wa.me/919876543210?text=Hello%20%26%20welcome');
  });
  it('rejects invalid phone numbers', () => {
    assert.equal(whatsappClickToChat('not-a-number', 'Hello'), null);
  });
});
