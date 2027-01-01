// The orders that were run on the real Sepolia contract, so that anybody can look at them at once.
export const REAL_CONTRACT = '0x055E88A66166E5bC40511d442F237a0F7AB8061a'
export const REAL_ORDERS = [
  {
    id: 1, story: 'sealed', title: 'Broken inside a sealed box', photo: 'cup-cracked.jpg',
    result: 'The jury found real damage but no culprit. Three firms shared the loss, and the buyer got ₹1,200 back.',
    payout: '0x385fba575542cb8aba1d0e14d7cde8b3f0a961b9a5a81bd9f9a25ae2dc1f47c4',
    verdict: '0x5b475a12cb197e460f912316c17eb1f1d999d124f2b2155c472822c49d569344',
  },
  {
    id: 3, story: 'brick', title: 'A brick in the return', photo: 'brick.jpg',
    result: 'The box was 510 g lighter when the buyer gave it back. The buyer pays, and the seller keeps the full ₹2,000.',
    payout: '0x91cbe8ba786e6205fc071f2a322282991ba5c61954420819e29a016d45fe4c93',
    verdict: '0xa57dcf6e58b15ea1c06da7573b68102fbe46ce37564eba1f9b4434ef6ce271e3',
  },
]
export const realOrder = (client, id) =>
  (!client.sandbox && client.address?.toLowerCase() === REAL_CONTRACT.toLowerCase() ? REAL_ORDERS.find((o) => o.id === id) : undefined)
