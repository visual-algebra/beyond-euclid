# Beyond Euclid

[Open the app](https://visual-algebra.github.io/beyond-euclid/) · [Ugly Sweater Theorem](https://visual-algebra.github.io/ugly-sweater-theorem/) · [Euclid’s trap](https://visual-algebra.github.io/euclids-trap/)

Choose **[Euclidean](https://visual-algebra.github.io/beyond-euclid/#euclidean)**, **Bianchi**, **Dedekind–Hasse** or **Compare**. Play in any of the nine imaginary quadratic principal ideal domains. Open `index.html` directly for offline use.

## Three division rules

For $z=a/b$, choose a center $q/p$ with $|q-pz|<1$. All three rules take $b'=qb-pa$, so the denominator norm strictly decreases. When $z=q/p$, the exact division has zero remainder. It counts as a division and adds no inversion.

- **Euclidean** uses only $p=1$ and sends $(a,b)$ to $(b,qb-a)$. It preserves the ideal. Only a quadratic integer permits exact division.
- **Bianchi** chooses $sq+tp=1$ and takes $a'=sa+tb$. The update has determinant one, so the ideal stays fixed. The last nonzero entry generates the initial ideal. The red disk of radius $1/p$ maps to the exterior of the blue disk of radius $1/p$ centered at $-s/p$.
- **Dedekind–Hasse** takes $a'=b$. With these inertial denominators, this preserves the ideal class. The last nonzero entry generates the final ideal, which can differ from the initial one. The image is outside the unit disk at zero.

The five norm-Euclidean rings use unit disks. For $m=-19,-43,-67,-163$, the inertial division covers use denominators through $2,3,4,7$, respectively. A row of centers $(u+vω)/p$ is displayed if $\gcd(v,p)=1$.

## Examples

- [The first paper example](https://visual-algebra.github.io/beyond-euclid/#paper-19) starts from $(-39+6ω,2+14ω)$. The Dedekind–Hasse ideal norms are 1, 4, 16 and 64.
- [The second paper example](https://visual-algebra.github.io/beyond-euclid/#paper-43) starts from $(-13-ω,-3+2ω)$. At the second step the point is exactly on the boundary of the half-unit disk at $ω/2$.
- [Bianchi finishes first](https://visual-algebra.github.io/beyond-euclid/#bianchi-first) and [fewer steps with more distance](https://visual-algebra.github.io/beyond-euclid/#long-jumps) illustrate why counts and jump lengths answer different questions.

## Build a seed

Click **Build a seed** in a game or in Compare. Select disk centers in forward order. The last one gives exact division. The builder starts there with the pair $(q,p)$ and works back one center at a time. For each earlier center it replaces $(a,b)$ with $(qa-tb,pa+sb)$ for Bianchi, $(qa-b,pa)$ for Dedekind–Hasse or $(qa-b,a)$ for Euclidean. Each reverse step appears in the table. The resulting starting seed is the quotient of the recovered starting pair.

The app checks every step forward, rejecting early exact division and nonreducing moves. **Play my path** follows the chosen disks even if a shorter route exists. In Compare, the other algorithms search independently. Select **Load paper example** for the three half-unit disks from the first example.

## Play and compare

**Euclidean** opens on the Gaussian integers and supports all nine rings. **Compare** initially pairs Bianchi and Dedekind–Hasse and can run any two or all three rules. **Try it yourself** opens a game with the original pair. A stalled Euclidean run stops at its last nonzero denominator. The shortest-route search can exhaust all strictly reducing options. Other strategies only report a dead end on the displayed path. Try [the gap example](https://visual-algebra.github.io/beyond-euclid/#gap), then open Euclid’s trap to allow quotients that keep or increase the norm.

The two apps pass the field and all four integer coefficients of the starting pair to each other. For offline links, put the two folders `euclids-trap` and `beyond-euclid` side by side.

Enter a starting pair to preserve its ideal exactly. In either game, you can also edit the two rational coordinates of the seed or pick it on the plot. This uses the least positive integer clearing both coordinates as the denominator. Switch modes to reuse the starting pair.

**New challenge** generates a seed with a requested minimum of 1 to 50 inversions. In a comparison, choose which algorithm has that minimum. **Show an optimal move** uses breadth-first search. Uncheck **Only disks containing the point** to explore boundary and exterior moves. These need not reduce the norm. Hints and minima always use strictly reducing choices.

**Play solution** starts at the initial pair. **Shortest route** searches by inversion count. **Smallest remainder** minimizes the next denominator norm. For the generalized algorithms, **Paper route** starts with $ω/2$ and then uses the smallest remainder. Equal immediate norms are ordered by denominator, row, then real coordinate. The comparison measures consecutive jumps $|z_{k+1}-z_k|$ along the displayed routes in the complex plane. These distances can depend on the Bézout lift. They are independent of pan and zoom.

Use the slider, arrow buttons or table rows to inspect a division. **Download** renders a looping GIF or a full HD MP4 in browsers with H.264 WebCodecs support. Encoding runs locally.

## Implementation

- `math.js` keeps the original pairs and computes exact ideal indices from the minors of the lattice generated by $a,ωa,b,ωb$. Only plotting and distances use floating point.
- `plot.js` and `geometry.js` draw the disks, arrows and inversion previews.
- `app.js` manages the games, examples and seed editors. `replay.js` drives the synchronized plots and tables. `animation-export.js` adapts the Visual Algebra GIF and MP4 writers for canvas.

Run `node --test test/*.cjs` with a recent version of Node.js. No dependencies or build step are required. GitHub Pages serves the root of main.
