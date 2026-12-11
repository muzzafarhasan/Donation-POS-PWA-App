window.addEventListener('load', async () => {
  try {
    const { saveMember, getMembers } = await import('js/data.js');
    const sample = [
      { name: 'Ali Khan', contactNo: '03001111111', idCardNo: 'CN-11111' },
      { name: 'Sara Ahmed', contactNo: '03002222222', idCardNo: 'CN-22222' },
      { name: 'Umar Shah', contactNo: '03003333333', idCardNo: '' },
      { name: 'Zara Malik', contactNo: '', idCardNo: 'CN-44444' },
      { name: 'Bilal Raza', contactNo: '03005555555', idCardNo: 'CN-55555' },
      { name: 'Nadia Khan', contactNo: '03006666666', idCardNo: '' },
      { name: 'Farhan Ali', contactNo: '', idCardNo: 'CN-77777' },
    ];
    await saveMember({ name: 'Walk-in', contactNo: '', idCardNo: '', id: 'walkin' });
    for (const m of sample) {
      await saveMember(m);
    }
    const list = await getMembers();
    console.log('member-seed: loaded', list.length, 'members');
  } catch (e) {
    console.error('member-seed: failed', e);
  }
}, { once: true });
