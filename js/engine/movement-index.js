/* Movement popularity (1-10) and extra search names, researched 2026-12-15.
   Popularity only breaks ties at generation; browse lists stay A-Z. */
const MOVEMENT_INDEX = {
  "Treadmill incline walk":[9,"incline treadmill walk; 12-3-30; treadmill walk"],
  "Bike easy spin":[9,"spin bike"],
  "Rower easy pace":[8,"rowing machine; erg; concept2 row"],
  "Stair climber easy pace":[7,"stairmaster; stair stepper; step mill"],
  "Leg swings":[6,"dynamic leg swings; hip swings"],
  "World's greatest stretch":[6,"spiderman lunge with rotation; lunge with t-spine rotation"],
  "Cat-cow":[6,"cat camel; cat cow stretch"],
  "Band pull-apart":[7,"resistance band pull apart; banded pull apart"],
  "Band dislocates":[4,"band pass-through; shoulder dislocates; pass throughs"],
  "Glute bridge":[8,"hip bridge; bodyweight glute bridge; floor bridge"],
  "Bird dog":[7,"quadruped opposite arm leg raise"],
  "90/90 hip switch":[5,"90/90 stretch; 90 90 hip rotations"],
  "Ankle rocks":[3,"ankle mobility rock; knee-to-wall ankle stretch; ankle dorsiflexion rock"],
  "Thoracic rotation":[5,"open book; quadruped t-spine rotation; thread the needle"],
  "Dead hang":[5,"bar hang; passive hang"],
  "Couch stretch":[5,"quad stretch against wall; hip flexor couch stretch"],
  "Child's pose reach":[5,"child's pose; extended child's pose; prayer stretch"],
  "Goblet squat":[7,"dumbbell goblet squat"],
  "Box squat":[5,"squat to box; barbell box squat"],
  "Leg press":[9,"45-degree leg press; sled leg press"],
  "Hack squat":[7,"machine hack squat; hack squat machine"],
  "Barbell back squat":[10,"back squat; barbell squat; squat"],
  "Barbell front squat":[7,"front squat"],
  "Bulgarian split squat":[6,"rear-foot elevated split squat; rFESS"],
  "Walking lunge":[7,"dumbbell walking lunge; walking lunges"],
  "Reverse lunge":[7,"dumbbell reverse lunge; backward lunge"],
  "Step-up":[7,"dumbbell step-up; box step-up; bench step-up"],
  "Leg extension":[8,"machine leg extension; quad extension; seated leg extension"],
  "Dumbbell RDL":[7,"dumbbell Romanian deadlift; dB RDL; romanian deadlift"],
  "Barbell RDL":[8,"barbell Romanian deadlift; romanian deadlift; rDL"],
  "Kettlebell deadlift":[6,"kB deadlift; kettlebell sumo deadlift"],
  "Trap bar deadlift":[8,"hex bar deadlift"],
  "Conventional deadlift":[9,"barbell deadlift; deadlift"],
  "Hip thrust":[8,"barbell hip thrust; glute thrust"],
  "Single-leg RDL":[6,"single-leg Romanian deadlift; one-leg RDL; sL RDL"],
  "Seated hamstring curl":[6,"seated leg curl"],
  "Cable pull-through":[5,"pull through"],
  "Push-up":[9,"press-up; floor push-up"],
  "Incline push-up":[6,"hands-elevated push-up; bench push-up; counter push-up"],
  "Machine chest press":[8,"seated chest press; chest press machine; machine bench press"],
  "Dumbbell bench press":[9,"dB bench press; dumbbell chest press; flat dumbbell press"],
  "Barbell bench press":[10,"bench press; flat bench; barbell chest press"],
  "Incline dumbbell press":[9,"incline DB press; incline dumbbell bench press"],
  "Incline barbell bench press":[8,"incline bench press; incline barbell press"],
  "Decline barbell bench press":[5,"decline bench press; decline press"],
  "Decline dumbbell bench press":[4,"decline DB press; decline dumbbell press"],
  "Neutral-grip dumbbell bench press":[5,"hammer grip dumbbell press; neutral grip DB press"],
  "Cable chest fly":[6,"cable fly; cable crossover; standing cable fly"],
  "Floor press":[4,"dumbbell floor press; floor chest press"],
  "Seated dumbbell press":[8,"seated dumbbell shoulder press; seated DB shoulder press; dumbbell overhead press"],
  "Machine shoulder press":[7,"shoulder press machine; seated machine press"],
  "Standing barbell press":[8,"overhead press; military press; oHP"],
  "Landmine press":[4,"single-arm landmine press; landmine shoulder press"],
  "Half-kneeling cable press":[3,"half kneeling cable shoulder press; kneeling single-arm cable press"],
  "Seated cable row":[8,"cable row; seated row; low row"],
  "Chest-supported row":[6,"incline dumbbell row; chest supported machine row"],
  "Single-arm machine row with iso hold":[3,"single-arm machine row; unilateral machine row; iso-hold row"],
  "One-arm dumbbell row":[8,"single-arm dumbbell row; one arm DB row; dumbbell row"],
  "Barbell bent row":[8,"bent-over row; barbell row; bent over barbell row"],
  "Inverted row":[6,"bodyweight row; australian pull-up; barbell inverted row"],
  "TRX row":[7,"suspension row; tRX inverted row; ring row"],
  "Lat pulldown":[9,"wide-grip pulldown; cable lat pulldown; pulldown"],
  "Assisted pull-up":[7,"machine assisted pull-up; gravitron"],
  "Pull-up":[9,"wide-grip pull-up; bodyweight pull-up"],
  "Chin-up":[8,"underhand pull-up; supinated pull-up"],
  "Straight-arm pulldown":[5,"straight arm lat pulldown; cable lat pullover; stiff-arm pulldown"],
  "Farmer carry":[7,"farmer's walk; farmer's carry; loaded carry"],
  "Single Arm farmer carry":[5,"suitcase carry; one-arm farmer carry; unilateral carry"],
  "Dead bug":[7,"supine opposite arm leg extension"],
  "Pallof press":[6,"cable anti-rotation press; anti-rotation press"],
  "Front plank":[9,"plank; forearm plank; elbow plank"],
  "Side plank":[7,"lateral plank; side bridge"],
  "Hanging knee raise":[6,"hanging knee tuck; captain's chair knee raise"],
  "Cable woodchop":[6,"cable chop; woodchopper; high-to-low cable chop"],
  "Ab wheel rollout":[5,"ab roller; ab rollout; wheel rollout"],
  "Dumbbell curl":[9,"dumbbell biceps curl"],
  "Cable curl":[6,"cable bicep curl; standing cable curl; rope cable curl"],
  "Triceps pushdown":[8,"cable triceps pushdown; rope pushdown; tricep pushdown"],
  "Overhead triceps extension":[6,"cable overhead triceps extension; overhead tricep extension; french press"],
  "Lateral raise":[8,"dumbbell lateral raise; side raise; side delt raise"],
  "Face pull":[6,"cable face pull; rope face pull; rear delt face pull"],
  "Rear delt fly":[6,"reverse fly; dumbbell rear delt raise; bent-over reverse fly"],
  "Calf raise":[8,"standing calf raise; machine calf raise"],
  "Rower":[8,"rowing machine; erg; concept2"],
  "Assault bike":[7,"air bike; fan bike; echo bike"],
  "Ski erg":[5,"ski machine"],
  "Incline treadmill":[7,"incline walk; 12-3-30"],
  "Stair climber":[7,"step mill"],
  "Stationary bike":[9,"exercise bike; spin bike; upright bike"],
  "Elliptical":[8,"elliptical trainer"],
  "Kettlebell swing":[8,"kB swing; russian swing; two-hand swing"],
  "VersaClimber":[3,"vertical climber"],
  "HIITMill forward drive":[1,"curved treadmill forward; manual treadmill push"],
  "HIITMill backward drive":[1,"backward treadmill walk; reverse curved treadmill"],
  "Treadmill":[10,"treadmill walk; treadmill run; jog"],
  "Jump rope":[7,"skipping rope; skipping; rope jumping"],
  "Med ball slam":[7,"medicine ball slam; ball slam; overhead slam"],
  "Box step-over":[4,"step-over"],
  "Mountain climber":[7,"mountain climbers; running plank; climbers"],
  "Plank shoulder tap":[6,"plank tap; shoulder taps; plank with shoulder taps"],
  "Hollow-body march":[3,"hollow march; hollow hold march; alternating hollow"],
  "Seated knee tuck":[5,"seated tuck; seated knee raise; knee tucks"],
  "Pallof step-out":[5,"pallof walk-out; pallof press with step; cable pallof walkout"],
  "Medicine ball chest pass":[5,"med ball chest throw; chest pass throw; wall ball chest pass"],
  "Plyometric push-up":[5,"clap push-up; explosive push-up; plyo push-up"],
  "Box jump":[7,"plyo box jump; jump onto box; box jumps"],
  "Broad jump":[5,"standing long jump; horizontal jump; standing broad jump"],
  "Medicine ball rotational throw":[5,"rotational med ball throw; med ball scoop toss; shotput throw"],
  "Skater bound":[5,"skater jump; lateral bound; skater hop"],
  "Pogo hops":[3,"pogo jumps; ankle hops; pogo jump"],
  "Agility ladder":[5,"speed ladder; ladder drills; footwork ladder"],
  "Lateral bound to stick":[3,"lateral bound and stick; single leg lateral bound; skater stick"],
  "Power clean":[5,"barbell power clean; clean; power clean from floor"],
  "Hang power clean":[4,"hang clean; power clean from hang"],
  "Push press":[5,"barbell push press; overhead push press"],
  "Medicine ball clean":[3,"med ball clean; ball clean to chest; med ball power clean"],
  "Pause back squat":[5,"paused squat; pause squat; back squat with pause"],
  "Tempo front squat":[3,"tempo squat; slow-eccentric front squat; front squat tempo"],
  "Smith machine squat":[7,"smith squat; smith machine back squat; smith squats"],
  "Zercher squat":[3,"barbell zercher squat; zercher; elbow-crook squat"],
  "Belt squat":[4,"belt squat machine; hip belt squat; dB belt squat"],
  "Front-foot-elevated split squat":[5,"fFE split squat; heel-elevated split squat"],
  "Deficit reverse lunge":[3,"deficit lunge; reverse lunge from deficit; elevated reverse lunge"],
  "Cyclist squat":[3,"heels-elevated squat; narrow stance heel-raised squat; tempo cyclist squat"],
  "Sissy squat":[3,"bodyweight sissy squat; sissy squat machine; knee-forward squat"],
  "Split squat":[7,"static lunge; dumbbell split squat; stationary lunge"],
  "Lateral lunge":[6,"side lunge; lateral squat"],
  "Box step-down":[5,"step-down; eccentric step down; lateral step-down"],
  "TRX-assisted split squat":[3,"tRX split squat; suspension split squat; strap-assisted split squat"],
  "Goblet reverse lunge":[5,"goblet lunge; reverse lunge goblet; dB goblet reverse lunge"],
  "Landmine reverse lunge":[3,"landmine lunge; barbell landmine lunge; landmine split lunge"],
  "Trap bar split squat":[3,"hex bar split squat; trap bar bulgarian; trap bar lunge"],
  "Curtsy lunge":[5,"curtsey lunge; curtsy squat; cross-behind lunge"],
  "Front-rack reverse lunge":[3,"front rack lunge; kettlebell rack lunge; barbell front rack lunge"],
  "Slider reverse lunge":[5,"sliding reverse lunge; slider lunge; gliding disc lunge"],
  "TRX-assisted squat":[5,"tRX squat; suspension squat; assisted squat"],
  "TRX chest press":[5,"suspension chest press; tRX push-up; strap chest press"],
  "TRX Y-raise":[3,"suspension Y raise; tRX Y fly; strap Y"],
  "TRX hamstring curl":[5,"suspension hamstring curl; tRX leg curl; strap hamstring curl"],
  "90 degree DB walks":[1,"dumbbell walk 90 degree elbow; 90-degree carry"],
  "Front-rack carry":[5,"front rack kettlebell carry; rack carry; goblet-style carry"],
  "Trap bar carry":[5,"hex bar carry; trap bar farmer carry; hex carry"],
  "Waiter carry":[5,"single-arm overhead carry; waiter walk"],
  "Dead bug with reach":[5,"dead bug reach; alternating dead bug"],
  "Half-kneeling band chop":[5,"half kneeling cable chop; band chop; kneeling chop"],
  "Half-kneeling band lift":[5,"half kneeling lift; band lift; reverse chop"],
  "Bird dog row":[5,"bird dog dumbbell row; quadruped row; bird dog with row"],
  "Machine leg press":[8,"sled leg press; seated leg press"],
  "Machine seated row":[8,"seated row machine; lever seated row; seated row"],
  "Machine lat pulldown":[9,"pulldown; cable lat pulldown"],
  "Deficit deadlift":[4,"deadlift from deficit; deficit pull; deficit conventional deadlift"],
  "Snatch-grip RDL":[3,"snatch grip Romanian deadlift; wide-grip RDL; snatch grip deadlift"],
  "Pause deadlift":[4,"paused deadlift; deadlift with pause; pause pull"],
  "Barbell good morning":[5,"good morning; barbell GM; bent-over good morning"],
  "Single-leg hip thrust":[6,"single leg glute bridge thrust; one-leg hip thrust; unilateral hip thrust"],
  "Nordic hamstring curl":[4,"nordic curl; nordics; nordic ham curl"],
  "Romanian deadlift (barbell, tempo)":[5,"tempo RDL; slow-eccentric RDL; barbell RDL tempo"],
  "45-degree back extension":[7,"hyperextension; back extension; 45 degree hyper"],
  "45-degree back extension (weighted)":[5,"weighted hyperextension; weighted back extension; hyper with plate"],
  "Close-grip bench press":[6,"cGBP; narrow-grip bench press; close grip bench"],
  "Pause bench press":[5,"paused bench; bench press with pause; pause bench"],
  "Weighted dip":[5,"weighted dips; dip with belt; belted dip"],
  "Dip":[7,"parallel bar dip; tricep dip; chest dip"],
  "Larsen press":[2,"larsen bench press; feet-up bench press; legs-up bench"],
  "Single-arm dumbbell bench press":[4,"one-arm DB bench; unilateral DB press"],
  "Deficit push-up":[3,"push-up on plates/handles"],
  "Archer push-up":[3,"side-to-side push-up"],
  "Seated barbell overhead press":[5,"seated barbell shoulder press; seated military press"],
  "Z-press":[3,"floor seated overhead press"],
  "Arnold press":[6,"arnold dumbbell press; rotating DB shoulder press"],
  "Single-arm dumbbell push press":[3,"one-arm DB push press"],
  "Weighted pull-up":[4,"belt pull-up"],
  "Pendlay row":[6,"strict barbell row from floor; dead-stop row"],
  "Meadows row":[4,"landmine one-arm row; staggered-stance landmine row"],
  "Seal row":[3,"prone barbell row on bench; bench-supported row"],
  "Landmine row":[4,"landmine barbell row; angled barbell row"],
  "Single arm Landmine row":[4,"one-arm landmine row"],
  "T-bar row":[6,"landmine T-bar row"],
  "Chest-supported T-bar row":[5,"chest supported row machine; t-bar row machine"],
  "Weighted chin-up":[4,"belt chin-up"],
  "Neutral-grip pull-up":[6,"parallel-grip pull-up; hammer-grip pull-up"],
  "Single-arm lat pulldown":[4,"one-arm cable pulldown; unilateral lat pulldown"],
  "Chest-supported dumbbell row":[6,"incline bench DB row; seal DB row; prone DB row"],
  "Barbell shrug":[6,"bB shrug; trap shrug"],
  "Incline dumbbell curl":[6,"incline DB curl; incline bicep curl"],
  "Hammer curl":[8,"dB hammer curl; neutral-grip curl"],
  "Preacher curl":[6,"preacher machine curl; eZ-bar preacher curl"],
  "Skull crusher":[6,"lying triceps extension; lying EZ bar extension"],
  "Close-grip push-up":[6,"diamond push-up; triceps push-up; narrow push-up"],
  "Cable lateral raise":[6,"cable side raise; single-arm cable lateral raise"],
  "Reverse pec deck":[6,"reverse fly machine; rear delt machine fly; pec deck rear delt"],
  "Standing calf raise (single-leg)":[5,"single-leg calf raise; one-leg standing calf raise"],
  "Seated calf raise":[6,"seated calf machine; soleus raise"],
  "Hanging leg raise":[6,"captain's chair leg raise; leg raise"],
  "Weighted plank":[5,"plank with plate; loaded plank"],
  "Copenhagen plank":[3,"copenhagen side plank; adductor plank"],
  "Landmine rotation":[5,"landmine twist; landmine rainbow; landmine 180"],
  "Turkish get-up":[4,"tGU; kettlebell get-up; get-up"],
  "Overhead carry":[5,"overhead waiter carry; waiter walk; overhead KB carry"],
  "Cable crunch":[6,"kneeling cable crunch; rope crunch"],
  "Power snatch":[3,"barbell power snatch; snatch"],
  "Hang power snatch":[3,"hang snatch; power snatch from hang"],
  "Clean pull":[3,"barbell clean pull"],
  "Push jerk":[3,"barbell push jerk; jerk"],
  "Barbell high pull":[3,"high pull; snatch-grip high pull"],
  "Depth jump":[3,"drop jump; box drop jump"],
  "Single-leg box jump":[3,"one-leg box jump; unilateral box jump"],
  "Lateral line hops":[4,"side-to-side line hops; lateral hops; line jumps"],
  "Med ball overhead throw":[4,"med ball overhead toss; backward overhead throw"],
  "Trap bar jump":[3,"hex bar jump; trap bar jump squat"],
  "Sprint":[6,"sprint intervals"],
  "Kettlebell snatch":[3,"kB snatch; one-arm KB snatch"],
  "Devil's press":[3,"devil press; dumbbell devil press"],
  "Bear crawl":[6,"bear walk; crawling"],
  "Scapular push-up":[5,"scap push-up; serratus push-up"],
  "Scapular pull-up":[5,"scap pull-up; scapular retraction hang"],
  "Wall slides":[6,"wall angels; wall slide with lift-off"],
  "Face pull (band, light)":[6,"band face pull; resistance band face pull"],
  "Push-up plus":[5,"serratus push-up; protraction push-up"],
  "Lat stretch on rack":[3,"rack lat stretch; overhead lat stretch; lat stretch"],
  "Banded shoulder external rotation":[6,"band ER; band external rotation; rotator cuff ER"],
  "Banded shoulder internal rotation":[5,"band IR; subscap band"],
  "Side-lying external rotation":[5,"side-lying DB ER; dumbbell external rotation"],
  "Tea cups":[1],
  "Arm circles":[7,"shoulder circles; arm rotations; arm swings"],
  "Bodyweight squat (easy)":[8,"air squat; bodyweight squat warm-up"],
  "Walking knee hug":[7,"knee hug walk; knee to chest walk; walking knee to chest"],
  "Monster walk (band)":[7,"banded monster walk; band walk; lateral band walk"],
  "Hip airplane":[2,"standing hip airplane; single-leg hip rotation"],
  "Jump rope (easy)":[7,"skipping rope; skipping"],
  "Elliptical easy":[7,"cross trainer; elliptical warm-up"],
  "Ski erg easy":[5,"ski machine"],
  "Dead bug (slow)":[7,"slow dead bug; dead bugs"],
  "Dumbbell chest fly":[6,"dB fly; dumbbell fly; chest fly"],
  "Pec deck":[7,"pec fly machine; machine fly; pec dec"],
  "Plate front raise hold":[3,"plate raise hold; plate front hold; plate hold"],
  "Bodyweight tricep extension":[5,"bodyweight triceps extension; rack triceps extension; bodyweight skull crusher"],
  "Wall sit":[6,"wall squat hold; isometric wall squat; wall sits"],
  "Frog pump":[4,"frog glute bridge; butterfly glute bridge; frog bridge"],
  "Banded glute kickback":[5,"band kickback; banded donkey kick; resistance band glute kickback"],
  "Glute bridge hold":[6,"isometric glute bridge; bridge hold; glute bridge isometric"],
  "Cable kickback":[6,"cable glute kickback; cable donkey kick; standing cable kickback"],
  "Doorway row":[2,"door row; door frame row"],
  "Towel door row":[1,"towel row; door towel row; towel row door"],
  "Prone T raise":[5,"prone T; prone T fly; lying T raise"],
  "Prone W raise":[5,"prone W; lying W raise; prone W pull"],
  "Prone Y raise":[5,"prone Y; y raise; prone Y-T-W"],
  "Pike push-up":[5,"pike press; elevated pike push-up"],
  "Chair squat":[6,"sit-to-stand squat; bench squat"],
  "Bodyweight squat":[8,"air squat; squat"],
  "Counter-assisted split squat":[3,"supported split squat; assisted split squat"],
  "Bodyweight reverse lunge":[7,"back lunge"],
  "Wall hip hinge":[3,"wall hip hinge drill; wall touch hinge; hip hinge drill"],
  "Counter-assisted single-leg RDL":[3,"supported single-leg RDL; assisted single-leg deadlift"],
  "Shoulder-elevated hip thrust":[5,"bodyweight hip thrust; bench hip thrust; elevated glute bridge"],
  "Band seated row":[6,"resistance band seated row; seated band row; floor band row"],
  "Band standing row":[5,"standing resistance band row; anchored band row"],
  "Single-arm band row":[5,"one-arm band row; unilateral band row"],
  "Half-kneeling band row":[3,"half kneeling resistance band row"],
  "Band bent-over row":[5,"banded bent-over row; band row stood on band"],
  "Band curl":[6,"band biceps curl; resistance band curl"],
  "Band lat pulldown":[5,"resistance band pulldown; banded lat pulldown"],
  "Kneeling band lat pulldown":[5,"kneeling band pulldown; kneeling banded lat pulldown"],
  "Single-arm band pulldown":[3,"one-arm band pulldown"],
  "Band straight-arm pulldown":[5,"band straight arm pushdown; banded lat pushdown"],
  "Band-assisted pull-up":[6,"banded pull-up; assisted pull-up with band"],
  "Band chest press":[5,"resistance band chest press; standing band press"],
  "Single-arm band chest press":[3,"one-arm band chest press"],
  "Band triceps pushdown":[5,"band tricep pushdown; resistance band triceps extension"],
  "Band overhead press":[5,"resistance band shoulder press; band shoulder press"],
  "Half-kneeling band overhead press":[3,"half kneeling band shoulder press"],
  "Band lateral raise":[5,"resistance band lateral raise; band side raise"],
  "Band-assisted squat":[3],
  "Band squat":[5,"resistance band squat; banded squat"],
  "Band RDL":[5,"banded Romanian deadlift; resistance band deadlift"],
  "Band pull-through":[5,"banded pull through"],
  "Seated band hip abduction":[5,"seated banded abduction; seated band clamshell"],
  "Band-assisted split squat":[3,"banded assisted split squat"],
  "Band reverse lunge":[3,"banded reverse lunge; resistance band lunge"],
  "Band suitcase march":[1,"banded suitcase march"],
  "Band Pallof press":[5,"banded Pallof press; resistance band Pallof"],
  "Band squat to overhead press":[5,"band thruster; banded thruster"],
  "Band-assisted hamstring stretch":[5,"band hamstring stretch; supine hamstring stretch with band"],
  "Kettlebell halo":[5,"kB halo; halo"],
  "Kettlebell hinge to wall":[1,"wall hinge with kettlebell"],
  "Kettlebell goblet squat":[7,"kB goblet squat"],
  "Kettlebell goblet box squat":[5,"goblet box squat; goblet squat to box"],
  "Kettlebell RDL":[6,"kB RDL; two-hand KB RDL"],
  "Kettlebell suitcase deadlift":[5,"suitcase deadlift; single-kettlebell deadlift"],
  "Kettlebell goblet reverse lunge":[5],
  "Kettlebell half-kneeling row":[3,"half kneeling KB row"],
  "Kettlebell single-arm row":[6,"one-arm kettlebell row; kB row"],
  "Kettlebell floor press":[5,"kB floor press"],
  "Kettlebell half-kneeling press":[3,"half kneeling KB press"],
  "Kettlebell overhead press":[5,"kB shoulder press; kettlebell shoulder press"],
  "Kettlebell glute bridge":[5,"kB glute bridge; weighted glute bridge"],
  "Kettlebell goblet carry":[5,"goblet carry; kB goblet walk"],
  "Kettlebell suitcase carry":[5,"suitcase carry"],
  "Single-arm backpack row":[3,"backpack row; one-arm backpack row"],
  "Backpack deadlift":[3,"loaded backpack deadlift"],
  "Backpack RDL":[3,"backpack Romanian deadlift"],
  "Backpack glute bridge":[3,"loaded backpack bridge"],
  "Backpack goblet squat":[3,"backpack squat; backpack front squat"],
  "Water jug squat":[3,"jug goblet squat; household goblet squat"],
  "Backpack reverse lunge":[3,"loaded backpack lunge"],
  "Staircase step-up":[5],
  "Water jug floor press":[1,"jug floor press; household floor press"],
  "Backpack push-up":[3,"weighted push-up with backpack; loaded push-up"],
  "Water jug overhead press":[3,"jug shoulder press; household overhead press"],
  "Duffel suitcase carry":[3,"bag carry; suitcase carry"],
  "Loaded stair climb":[3,"weighted stair climb; backpack stair climb"],
  "Easy outdoor walk":[8,"walk; easy walk; outdoor walk"],
  "Brisk walk":[7,"power walk; brisk walking; fast walk"],
  "Hill walk":[5,"incline walk; hill walking; hiking"],
  "Outdoor bike ride":[5,"bike ride; cycling; road cycling"],
  "Run-walk build":[5,"run-walk intervals; walk-run; couch to 5K intervals"],
  "Easy jog":[7,"jog; easy run; light jog"],
  "Weighted pack walk":[5,"rucking; ruck walk; weighted vest walk"],
  "Marching in place":[5,"march in place; high-knee march; seated march"],
  "Stair climb (house or outdoor)":[5,"stair climbing; stairs; stair walk"],
  "Stair step-up":[5,"box step-up"],
  "Chair sit-to-stand":[6,"sit-to-stand; chair stand; 30-second chair stand"],
  "Lateral step-touch":[5,"step touch; side step touch; side-to-side step"],
  "Step jack with overhead reach":[3,"step jack; low-impact jumping jack; modified jumping jack"],
  "Shadow boxing":[5,"boxing shadow drill; air boxing"]
};
const MOVEMENT_POPULARITY_DEFAULT = 5;

function movementIndexEntry(exercise) {
  if (!exercise) return null;
  return MOVEMENT_INDEX[exercise.baseName] || MOVEMENT_INDEX[exercise.name] || null;
}
function movementPopularity(exercise) {
  const own = Number(exercise && exercise.popularity);
  if (own >= 1 && own <= 10) return own;
  const entry = movementIndexEntry(exercise);
  return entry ? entry[0] : MOVEMENT_POPULARITY_DEFAULT;
}
/* 3 staple, 2 common, 1 niche */
function popularityBand(exercise) {
  const s = movementPopularity(exercise);
  return s >= 8 ? 3 : s >= 5 ? 2 : 1;
}

/* Search: spacing, hyphens, plurals, word order and one typo (6+ letters) don't matter. */
const MOVEMENT_MUSCLE_WORDS = { chest:"chest pec", back:"back lat", shoulders:"shoulder delt",
  frontdelt:"front delt shoulder", sidedelt:"side delt shoulder", reardelt:"rear delt shoulder",
  quads:"quad leg", hamstrings:"hamstring leg", glutes:"glute butt", arms:"arm",
  biceps:"bicep arm", triceps:"tricep arm", calves:"calf leg", core:"core ab" };
function movementSearchNorm(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9 ]+/g," ").replace(/\s+/g," ").trim();
}
function movementSearchStem(word) { return word.length >= 3 ? word.replace(/(es|s)$/,"") : word; }
function movementSearchEdits(a,b) {
  if (Math.abs(a.length - b.length) > 1) return 9;
  const row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
}
/* one typo: a wrong, missing, extra or swapped letter */
function movementSearchOneTypo(a,b) {
  if (a.length === b.length) {
    const diff = [];
    for (let i = 0; i < a.length && diff.length < 3; i++) if (a[i] !== b[i]) diff.push(i);
    if (diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]]) return true;
  }
  return movementSearchEdits(a,b) <= 1;
}
const movementSearchCache = new WeakMap();
function movementSearchIndex(exercise) {
  const cacheable = exercise && typeof exercise === "object";
  if (cacheable && movementSearchCache.has(exercise)) return movementSearchCache.get(exercise);
  const entry = movementIndexEntry(exercise);
  const aliases = Array.isArray(exercise && exercise.aliases) ? exercise.aliases : [];
  const phrases = [exercise && exercise.name, exercise && exercise.baseName, ...aliases, ...String(entry && entry[1] || "").split(";")]
    .map(movementSearchNorm).filter(Boolean);
  const starts = [];
  phrases.forEach((phrase) => { const w = phrase.split(" "); w.forEach((_,i) => starts.push(movementSearchStem(w.slice(i).join("")))); });
  const extra = [exercise && exercise.pattern, exercise && exercise.zone, exercise && exercise.region,
    ...((exercise && exercise.muscles) || []).map((m) => MOVEMENT_MUSCLE_WORDS[m] || m)].map(movementSearchNorm).join(" ");
  const names = [...new Set(phrases.join(" ").split(" ").filter(Boolean).map(movementSearchStem))];
  const words = [...new Set(names.concat(extra.split(" ").filter(Boolean).map(movementSearchStem)))];
  const index = { starts, words, names };
  if (cacheable) movementSearchCache.set(exercise,index);
  return index;
}
function movementMatchesQuery(exercise, query) {
  const q = movementSearchNorm(query);
  if (!q) return true;
  const index = movementSearchIndex(exercise), compact = movementSearchStem(q.replace(/ /g,""));
  if (compact.length >= 3 && index.starts.some((s) => s.startsWith(compact))) return true;
  return q.split(" ").every((word) => {
    const w = movementSearchStem(word);
    // Two letters ("ab", "db") must match a whole word, not the start of "abduction".
    return index.words.some((h) => w.length <= 2 ? h === w : h.startsWith(w)) || (w.length >= 6 && index.words.some((h) => movementSearchOneTypo(w,h)));
  });
}
/* Feedback picker rows carry only a name: look the movement up so its other names count. */
function movementMatchesName(name, query) {
  const lower = String(name || "").toLowerCase();
  const found = typeof LIBRARY !== "undefined" && Array.isArray(LIBRARY) ? LIBRARY.find((e) => String(e.name).toLowerCase() === lower) : null;
  return movementMatchesQuery(found || { name }, query);
}
