import { htmlTags } from './qa.service';

describe('QA HTML tag signatures', () => {
  it('ignores case, attributes and comments while counting closing and repeated tags', () => {
    expect(htmlTags('<STRONG title="a > b"><i>first</i><i>second</i></STRONG><br/><!-- <em></em> -->'))
      .toEqual(['/i','/i','/strong','br','i','i','strong']);
  });
  it('does not treat encoded angle brackets or comparison signs as tags', () => {
    expect(htmlTags('5 < 7 &lt;em&gt;example&lt;/em&gt;')).toEqual([]);
  });
});
