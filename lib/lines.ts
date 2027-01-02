// These lines are typeset from the photo, never spelled by the image model.
export type PrintStyle = 'ink'|'marquee'|'screen'|'receipt'|'varsity'|'graded'
type Billing = readonly [string,string,PrintStyle]
export const lines: Readonly<Partial<Record<number,Billing>>> = {
  26:['Kari MFing Morrison','made fetch happen.','ink'],
  27:['Pacey renamed the boat','Kari MFing Morrison.','screen'],
  28:['Kari MFing Morrison','knocked *NSYNC off #1.','marquee'],
  29:['Kari MFing Morrison','finally told them why.','marquee'],
  30:['The One Where','Kari Can Afford the Rent','screen'],
  31:['Even Cher’s closet','called Kari for advice.','ink'],
  34:['Dan Scott had a daughter.','Kari MFing Morrison.','screen'],
  36:['Chris Keller opened for','Kari MFing Morrison.','marquee'],
  37:['Kari MFing Morrison','returned both Scott brothers.','receipt'],
  38:['Lucas passed. Nathan watched.','Kari MFing Morrison hit the three.','varsity'],
  39:['People always leave.','Kari MFing Morrison stayed.','ink'],
  40:['Kari MFing Morrison','did Chutney’s perm.','ink'],
  41:['Kari MFing Morrison','unplugged Paolo.','marquee'],
  42:['Sparky stole spirit fingers','from Kari MFing Morrison.','varsity'],
  43:['Genovia had an older heir.','Kari MFing Morrison.','screen'],
  44:['Kari MFing Morrison','kept her glasses on.','ink'],
  45:['Salem got a hundred years.','Kari got it down to nine lives.','screen'],
  46:['Kari MFing Morrison swears','it was already lit.','screen'],
  47:['Kari MFing Morrison said','“Scoot.”','screen'],
  48:['Kari MFing Morrison','put all five in Room 22.','marquee'],
  49:['Joey shared food.','With Kari MFing Morrison.','screen'],
  50:['Kari MFing Morrison','saw her totally pause.','ink'],
  51:['Kari MFing Morrison','had it on LimeWire.','marquee'],
  52:['Kari gave Rachel an F.','Front AND back.','graded'],
  53:['I, Ross, take thee…','Kari MFing Morrison.','screen'],
  54:['And 22 for Gretchen Wieners.','Love, Kari MFing Morrison.','ink'],
  55:['Kari to Nick Carter','“Make it out to Justin.”','screen'],
  56:['Kari MFing Morrison','tumble-dried an Alaïa.','ink'],
  57:['Kari MFing Morrison','opened across the street.','marquee'],
  58:['Miranda said cerulean.','Kari said, “So… blue.”','screen'],
  59:['Kari caught the bouquet.','Emily was aiming.','screen'],
  60:['Kari made Ross practice.','“RAY. CHEL.”','screen'],
  61:['Ross yelled “PIVOT!”','Kari held the elevator.','screen'],
  62:['Rachel got off the plane.','Kari got the Paris job.','screen'],
  63:['“Right this way, Kari.”','“Rachel, we’ll buzz you.”','screen'],
  64:['“The Rachel, Kari?”','“I said the pretty one.”','screen'],
  65:['Lucas said, “It’s you.”','Kari made him point.','varsity'],
  66:['“I wrote you 365 letters.”','“Allie, I’m talking to Kari.”','screen'],
  67:['Kari MFing Morrison','has the deck and the conn.','screen'],
  68:['They told Kari to take cover.','She gave it instead.','screen'],
  69:['Kari called.','“Mom? It’s her again.”','screen']
}

export function tagline(id:number) {
  return lines[id]?.slice(0,2).join(' ')
}
