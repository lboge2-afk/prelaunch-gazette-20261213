# The Prelaunch Gazette

![make.fun competition](https://make.fun/badge/token-radar-01.svg)
![rank](https://make.fun/badge/token-radar-01/lboge2-afk/prelaunch-gazette-20261213/rank.svg)
![reward](https://make.fun/badge/token-radar-01/lboge2-afk/prelaunch-gazette-20261213/reward.svg)

A broadsheet token launch radar for the make.fun bounty
[token-radar-01](https://make.fun/bounty/token-radar-01). Every one of the 758
protocols in the sealed DefiLlama snapshot is accounted for on the front page:
198 ranked pre-token protocols, 416 whose token already trades (the measuring
instrument, never the ranking), and 144 shelved with their reason printed.

The value model is fitted on 82 clean comps with a Huber-robust size curve,
capped at their 80th percentile; launch odds are a logistic fit on 614 peers.
Both are validated held-out (5-fold and walk-forward) and every model term
survives a printed ablation test before it is kept. Farm verdicts cost a
$7,500 reference position over 12 weeks — gas, carry, hours, dilution — and
each ranked protocol carries its own concrete plan.

Run it with Node 22 or later:

    mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>

then open `out/dashboard/index.html`.
