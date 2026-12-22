/**
 * The templates the editor offers: for each, a sidebar's rows and the headings an article
 * of that kind usually has.
 *
 * The facts asked for are those of Wikipedia's infobox for the subject, less what a world in
 * the 1930s has no use for (websites, ISBNs). Their order and grouping are this site's own:
 *
 *   1. the pictures;
 *   2. with no heading over them, the few rows that say what the thing is;
 *   3. everything else in sections, each under the name used across the site ("Geography",
 *      "Administration", "Demographics", "Leadership", "Personal Details"), so the same kind of
 *      fact sits under the same heading on every page. Time runs forward within a section.
 *
 * Rows are written one section a line: `[Flag]` is a picture and its caption, `>Total` a
 * bulleted row under the one before, `||` two columns side by side, `=` a value with no label,
 * `@` an office and its term. A line with no `#` comes before every section or not at all.
 *
 * A writer adds and removes rows freely: an empty row, and a heading with nothing under it, is
 * never written to the page. A template belongs to the editor alone. What a page stores is its
 * `type`, which files it in a category; several templates share one. `also` is what else a
 * writer might search for.
 *
 * Some labels are read by the category pages (lib/sidebar.mjs): Date, Location, Result,
 * Founded, Total, Land Area, Semi-Major Axis, Mass, Satellites, Service Branches, Commander,
 * Level on Pyramid, Class. Renaming one here takes it off those pages.
 */
/** [group, id, name, type, also, rows, headings]. A heading led by "- " is a subheading. */
const LIST = [
  // ---- space ----
  ['Space', 'planet', 'Planet or Moon', 'celestial', 'dwarf planet satellite world', `
    []
    # Discovery: Discovered by, Discovery Date, Named after
    # Orbital Characteristics: Central Body, Semi-Major Axis, Eccentricity, Inclination, Orbital Period, Average Orbital Speed, Satellites
    # Rotational Characteristics: Axial Tilt, Rotational Period
    # Physical Characteristics: Mass, Surface Area, Volume, Mean Radius, Mean Density, Surface Gravity, Escape Velocity, Albedo, Magnitude
    # Surface Conditions: Effective Temperature, Surface Temperature, Surface Pressure, Atmospheric Composition`,
    ['Nomenclature', 'History', 'Characteristics', '- Physical Properties', '- Surface Conditions', '- Geology', 'Orbit and Rotation', 'Satellites', 'Observation']],
  ['Space', 'star', 'Star', 'celestial', 'sun giant dwarf pulsar', `
    []
    Names, Adjectives, Symbol, Named after, Other Designations
    # Observation Data: Constellation, Right Ascension, Declination, Distance, Angular Size, Apparent Magnitude, Absolute Magnitude
    # Classification: Evolutionary Stage, Spectral Type, Variable Type, Color Index (B-V)
    # Orbital Characteristics: Companion, Separation, Eccentricity, Orbital Period
    # Orbit About Galactic Center: Distance to Galactic Center, Orbital Speed, Galactic Period
    # Rotational Characteristics: Axial Tilt, North Pole Right Ascension, North Pole Declination, Rotational Period, Rotational Velocity
    # Physical Characteristics: Age, Mass, Radius, Flattening, Surface Area, Volume, Mean Density, Surface Gravity, Moment of Inertia Factor, Escape Velocity, Luminosity, Mean Radiance
    # Temperature: Core Temperature, Surface Temperature, Corona Temperature
    # Composition: Metallicity, Photosphere Composition`,
    ['Nomenclature', 'Observation History', 'Characteristics', 'Evolution', 'Planetary System']],
  ['Space', 'black-hole', 'Black Hole', 'celestial', 'neutron star compact object', `
    []
    Named after, Other Designations
    # Discovery: Discovered by, Discovery Date
    # Observation Data: Constellation, Right Ascension, Declination, Distance, Apparent Magnitude, Absolute Magnitude
    # Classification: Type, Progenitor, Accretion
    # Orbital Characteristics: Companion, Separation, Eccentricity, Orbital Period
    # Physical Characteristics: Mass, Schwarzschild Radius, Spin, Age`,
    ['Nomenclature', 'Discovery', 'Formation', 'Characteristics', 'Effects on Surrounding Bodies', 'In Culture']],
  ['Space', 'planetary-system', 'Planetary System', 'celestial', 'star system solar system', `
    []
    Age, Location, Nearest Star, Nearest Planetary System
    # Population: Stellar Objects, Planets, Dwarf Planets, Natural Satellites, Minor Planets, Comets
    # Planetary System: Stellar Configuration, Star Spectral Type, Stellar Mass, Frost Line, Outermost Semi-Major Axis, Heliopause, Hill Sphere
    # Orbit About Galactic Center: Distance to Galactic Center, Orbital Speed, Orbital Period, Inclination to Galactic Plane`,
    ['Nomenclature', 'Formation and Evolution', 'Structure and Composition', 'Stars', 'Planets', 'Minor Bodies', 'Galactic Context']],
  ['Space', 'galaxy', 'Galaxy', 'celestial', 'spiral elliptical', `
    []
    Named after, Other Designations
    # Observation Data: Constellation, Right Ascension, Declination, Distance, Apparent Magnitude, Absolute Magnitude, Apparent Size
    # Classification: Type, Group or Cluster
    # Physical Characteristics: Mass, Number of Stars, Diameter, Thickness, Notable Features`,
    ['Nomenclature', 'Observation History', 'Structure', '- Galactic Center', '- Spiral Arms', '- Halo', 'Formation', 'Environment']],
  ['Space', 'nebula', 'Nebula', 'celestial', 'supernova remnant cloud', `
    []
    Named after, Other Designations
    # Discovery: Discovered by, Discovery Date
    # Observation Data: Constellation, Right Ascension, Declination, Distance, Apparent Magnitude, Absolute Magnitude, Apparent Size
    # Classification: Type, Illuminated by
    # Physical Characteristics: Radius, Dimensions, Notable Features`,
    ['Nomenclature', 'Observation History', 'Structure', 'Formation', 'In Culture']],
  ['Space', 'star-cluster', 'Star Cluster', 'celestial', 'open globular', `
    []
    Named after, Other Designations
    # Observation Data: Constellation, Right Ascension, Declination, Distance, Apparent Magnitude, Absolute Magnitude, Apparent Size
    # Classification: Type, Associations
    # Physical Characteristics: Mass, Radius, Number of Stars, Age, Notable Features`,
    ['Nomenclature', 'Observation History', 'Characteristics', 'Notable Members', 'In Culture']],
  ['Space', 'constellation', 'Constellation', 'celestial', 'asterism zodiac', `
    []
    Abbreviation, Genitive, Symbolism
    # Observation Data: Right Ascension, Declination, Quadrant, Area, Best Visible
    # Stars: Main Stars, Brightest Star, Nearest Star, Stars With Planets
    # Features: Deep-Sky Objects, Meteor Showers, Bordering Constellations`,
    ['Nomenclature', 'History and Mythology', 'Characteristics', 'Features', '- Stars', '- Deep-Sky Objects', 'Navigation']],
  ['Space', 'comet', 'Comet or Asteroid', 'celestial', 'minor planet meteor', `
    []
    Type, Alternative Designations
    # Discovery: Discovered by, Discovery Date, Named after
    # Orbital Characteristics: Central Body, Perihelion, Aphelion, Semi-Major Axis, Eccentricity, Inclination, Orbital Period, Last Perihelion, Next Perihelion
    # Rotational Characteristics: Rotational Period
    # Physical Characteristics: Mass, Dimensions, Mean Density, Albedo, Magnitude`,
    ['Nomenclature', 'Discovery', 'Orbit', 'Physical Characteristics', 'Apparitions', 'In Culture']],
  ['Space', 'belt', 'Belt or Disc', 'celestial', 'asteroid belt debris disk ring cloud', `
    []
    Type, Central Body
    # Discovery: Discovered by, Discovery Date, Named after
    # Dimensions: Inner Edge, Outer Edge, Thickness
    # Physical Characteristics: Total Mass, Composition, Known Objects, Largest Objects`,
    ['Nomenclature', 'Observation History', 'Origin', 'Characteristics', 'Largest Objects']],
  // ---- history ----
  ['History', 'conflict', 'Military Conflict', 'event', 'war battle front campaign siege operation theater', `
    []
    =
    Date, Location, Result, Territorial Changes
    # Belligerents: ||
    # Commanders and Leaders: ||
    # Units Involved: ||
    # Strength: ||
    # Casualties and Losses: ||, =`,
    ['Background', 'Prelude', 'Opposing Forces', 'Course', 'Aftermath', '- Casualties', 'Legacy']],
  ['History', 'incident', 'Incident', 'event', 'disaster assassination attack massacre earthquake accident crisis riot coup', `
    []
    Date, Time, Duration, Location, Type, Cause, Target, Result
    # Casualties and Losses: Deaths, Injuries, Missing, Property Damage
    # Perpetrators: Perpetrators, Motive, Weapons
    # Inquiry: Inquiries, Accused, Verdict, Sentence`,
    ['Background', 'Event', 'Response', 'Investigation', 'Aftermath', 'Legacy']],
  ['History', 'treaty', 'Treaty', 'event', 'agreement pact accord conference armistice', `
    []
    Type, Context, Date, Location, Result
    # Parties: Mediators, Negotiators, Signatories, Ratifiers
    # History: Drafted, Ratified, Effective, Expired, Replaces, Replaced by
    # Miscellaneous Info: Conditions, Languages`,
    ['Background', 'Negotiations', 'Terms', 'Ratification', 'Reactions', 'Aftermath']],
  ['History', 'election', 'Election', 'event', 'referendum vote', `
    []
    Date, Country, Result
    # Electorate: Seats Contested, Seats for Majority, Registered Voters, Turnout
    # Leaders: ||
    # Parties: ||
    # Popular Vote: ||
    # Seats Won: ||
    # Officeholder: Office, Before, Elected`,
    ['Background', 'Electoral System', 'Parties and Candidates', 'Campaign', 'Results', 'Aftermath']],
  ['History', 'law', 'Law or Resolution', 'event', 'constitution act bill legislation edict motion', `
    []
    Type, Legislature, Date, Location, Result
    # Legislative History: Introduced by, Introduced, Voting Summary, First Chamber, Second Chamber, Signed by
    # Status: Territorial Extent, Effective, Repealed, Replaces, Amends, Outcome`,
    ['Background', 'Provisions', 'Passage', '- Debate', '- Vote', 'Reception', 'Effects']],
  ['History', 'former-country', 'Former Country', 'overview', 'empire kingdom historical state dissolved colony', `
    [Flag] [Coat of Arms] [Location]
    Motto, Anthem, Capital, Largest City
    # Administration: Status, Government, Head of State, Head of Government, Legislature
    # History: Historical Era, Established, Key Events, Disestablished
    # Demographics: Population, >Total, >Density, Ethnic Groups, Religion, Official Languages, Demonym(s), GDP (PPP), >Total, >Per Capita, Currency
    # Miscellaneous Info: Land Area, Water Area, Driving Side
    # Succession: Preceded by, Succeeded by, Today Part of`,
    ['Etymology', 'History', '- Establishment', '- Dissolution', 'Government', 'Military', 'Economy', 'Demographics', 'Legacy']],
  ['History', 'period', 'Historical Period', 'event', 'era age epoch dynasty reign', `
    []
    Date, Location, Including
    # Leadership: Monarchs, Leaders
    # Chronology: Key Events, Preceded by, Followed by`,
    ['Etymology', 'Background', 'Politics', 'Society', 'Economy', 'Culture', 'End of the Period', 'Historiography']],
  // ---- people ----
  ['People', 'character', 'Officeholder', 'character', 'politician monarch military officer minister shogun general', `
    []
    @, Preceded by, Succeeded by
    # Personal Details: Born, Died, Nationality, Ethnicity, Religion, Parents, Spouse, Children, Relatives, Alma Mater, Political Party
    # Military Career: Allegiance, Branch, Years of Service, Rank, Unit, Commands, Conflicts, Awards
    # Nichirian Name: Kanji, Aldrige Rōmaji, Given Name Meaning, Literal Meaning`,
    ['Early Life and Education', 'Military Career', 'Political Career', 'Personal Life', 'Legacy']],
  ['People', 'footballer', 'Footballer', 'character', 'player athlete sport', `
    []
    # Personal Details: Full Name, Born, Died, Nationality, Height
    # Team Information: Current Team, Position, Number
    # Senior Career: ||
    # International Career: ||
    # Managerial Career: ||
    # Nichirian Name: Kanji, Aldrige Rōmaji, Given Name Meaning, Literal Meaning`,
    ['Early Life', 'Club Career', 'International Career', 'Style of Play', 'Personal Life', 'Honours']],
  ['People', 'person', 'Person', 'character', 'artist writer scientist academic singer actor businessperson musician entertainer', `
    []
    # Personal Details: Born, Died, Nationality, Ethnicity, Religion, Parents, Spouse, Children, Relatives, Alma Mater
    # Career: Occupation, Field, Employer, Years Active, Known for, Notable Works, Movement, Awards
    # Nichirian Name: Kanji, Aldrige Rōmaji, Given Name Meaning, Literal Meaning`,
    ['Early Life and Education', 'Career', 'Works', 'Personal Life', 'Legacy']],
  // ---- politics ----
  ['Politics', 'overview', 'Nation', 'overview', 'country state territory', `
    [Flag] [Coat of Arms] [Location]
    Motto, Anthem, Capital, Largest City
    # Administration: Government, Head of State, Head of Government, Legislature, Upper House, Lower House, Formation
    # Demographics: Population, >Total, >Density, Ethnic Groups, Religion, Official Languages, Recognized Regional Languages, Demonym(s), GDP (PPP), >Total, >Per Capita, Currency, Life Expectancy, Literacy Rate, HDI
    # Miscellaneous Info: Land Area, Water Area, Date Format, Driving Side, Alpha-2 Code, Alpha-3 Code`,
    ['Etymology', 'History', 'Military', 'Government', 'Economy', 'Geography', '- Topography', '- Climate', 'Demographics', '- Ethnic Groups', '- Languages', '- Religion', 'Culture']],
  ['Politics', 'party', 'Political Party', 'organization', 'movement faction', `
    [Emblem]
    Abbreviation, Slogan, Anthem, Headquarters, Newspaper
    # Leadership: Leader, Chairperson, General Secretary
    # Politics: Ideology, Political Position, Religion, Colors
    # Representation: Upper House, Lower House
    # Membership: Members, Youth Wing, Paramilitary Wing
    # History: Founded, Founder, Split from, Merger of, Preceded by, Dissolved, Succeeded by`,
    ['History', 'Ideology', 'Organization', 'Electoral Results', 'Leaders']],
  ['Politics', 'legislature', 'Legislature', 'organization', 'parliament congress senate diet assembly', `
    [Emblem] [Meeting Place]
    Type, Chambers, Meeting Place
    # Leadership: Presiding Officer, Majority Leader, Opposition Leader
    # Structure: Seats, Political Groups, Committees, Length of Term, Term Limits, Authority
    # Elections: Voting System, Last Election, Next Election
    # History: Founded, Preceded by, Disbanded, Succeeded by`,
    ['History', 'Powers', 'Composition', 'Elections', 'Procedure', 'Seat']],
  ['Politics', 'agency', 'Government Agency', 'organization', 'ministry department bureau intelligence police', `
    [Emblem]
    Motto, Headquarters, Type, Jurisdiction
    # Leadership: Minister Responsible, Director, Deputy Director
    # Structure: Parent Department, Child Agencies, Key Documents
    # Personnel: Employees
    # Expenditure: Budget
    # History: Founded, Preceded by, Dissolved, Succeeded by`,
    ['History', 'Responsibilities', 'Organization', 'Operations', 'Directors']],
  ['Politics', 'dynasty', 'Dynasty', 'organization', 'noble house family clan royal', `
    [Coat of Arms]
    Motto, Country, Place of Origin, Parent House
    # Leadership: Current Head, Titles, Estates, Cadet Branches
    # History: Founded, Founder, Final Ruler, Dissolved`,
    ['Origins', 'History', 'Titles', 'Members', 'Estates', 'Heraldry']],
  ['Politics', 'organization', 'Organization', 'organization', 'society company association secret military contractor', `
    [Emblem]
    Abbreviation, Motto, Headquarters, Founded, Founder, Dissolved
    # Purpose: Type, Purpose, Region Served
    # Leadership: Director, Deputy Director, Key People
    # Structure: Parent Organization, Subsidiaries
    # Personnel: Members, Active Personnel, Reserve Personnel
    # Finances: Revenue, Budget`,
    ['Etymology', 'History', 'Structure', 'Activities', 'Notable Members']],
  ['Politics', 'ideology', 'Ideology', 'ideology', 'philosophy doctrine movement', `
    []
    Type, Founded, Founder, Key Figures, Key Texts
    # Politics: Political Position, Region
    # Lineage: Part of, Influenced by, Influenced, Variants, Opposed to`,
    ['Etymology', 'Theory', 'History', 'Variants', 'Criticism']],
  // ---- military ----
  ['Military', 'military', 'Armed Forces', 'military', 'army navy national', `
    [Flag]
    Motto, March, Founded, Disbanded, Service Branches, Headquarters
    # Leadership: Commander-in-Chief, Minister of Defense, Chief of the General Staff
    # Personnel: Military Age, Conscription, Active Personnel, Reserve Personnel
    # Expenditure: Budget, >Percent of GDP
    # Industry: Domestic Suppliers, Foreign Suppliers, Annual Imports, Annual Exports`,
    ['History', 'Structure', 'Doctrine', 'Ranks', 'Statistics', '- Ground Forces', '- Naval Forces', '- Air Forces']],
  ['Military', 'unit', 'Military Unit', 'military', 'division regiment fleet army corps squadron brigade', `
    [Insignia]
    Nickname, Motto, March, Founded, Disbanded
    # Organization: Country, Allegiance, Branch, Type, Role, Part of, Size, Garrison
    # Leadership: Commander, Chief of Staff, Notable Commanders
    # History: Engagements, Decorations
    # Equipment: Equipment, Colors`,
    ['History', '- Formation', '- Service', 'Organization', 'Equipment', 'Commanders', 'Honours']],
  ['Military', 'ship', 'Ship', 'military', 'warship battleship cruiser submarine carrier vessel liner', `
    []
    Country, Operator, Class, Type, Namesake
    # Service History: Builder, Laid Down, Launched, Commissioned, Homeport, Decommissioned, Fate
    # Dimensions: Displacement, Length, Beam, Draft
    # Performance: Propulsion, Speed, Range, Complement
    # Armament: Armament, Armor, Aircraft Carried`,
    ['Design', 'Construction', 'Service History', 'Fate', 'Legacy']],
  ['Military', 'aircraft', 'Aircraft', 'military', 'airplane fighter bomber airship', `
    []
    Type, Country of Origin, Manufacturer, Designer
    # Service History: First Flight, Introduced, Retired, Status, Primary Users
    # Production: Number Built, Unit Cost, Developed from, Variants
    # Dimensions: Crew, Length, Wingspan, Gross Weight
    # Performance: Powerplant, Maximum Speed, Range, Service Ceiling
    # Armament: Guns, Bombs`,
    ['Development', 'Design', 'Operational History', 'Variants', 'Operators']],
  ['Military', 'weapon', 'Weapon or Vehicle', 'military', 'gun rifle tank artillery sword armored car', `
    []
    Type, Country of Origin, Manufacturer, Designer
    # Service History: In Service, Used by, Wars
    # Production: Designed, Produced, Number Built, Unit Cost, Variants
    # Dimensions: Mass, Length, Width, Height, Crew
    # Performance: Engine, Maximum Speed, Range
    # Armament: Main Armament, Caliber, Feed System, Rate of Fire, Effective Range, Armor`,
    ['Development', 'Design', 'Service History', 'Variants', 'Operators']],
  // ---- places ----
  ['Places', 'city', 'City', 'city', 'town capital settlement port', `
    [] [Flag] [Location]
    Nickname, Motto
    # Geography: Country, Region, Prefecture, Elevation, Area, >Total, >Metropolitan
    # Administration: Body, Type, Governor, Founded
    # Demographics: Population, >Total, >Density, >Metropolitan, Ethnic Groups, Religion, Demonym(s), GDP (PPP), >Total, >Per Capita, Life Expectancy, Literacy Rate`,
    ['Etymology', 'History', 'Government', 'Economy', 'Geography', '- Climate', 'Demographics', 'Culture', 'Transportation', 'Landmarks']],
  ['Places', 'subdivision', 'Subdivision', 'subdivision', 'province state county territory prefecture region', `
    [Flag] [Emblem] [Location]
    Motto
    # Geography: Country, Capital, Largest City, Highest Elevation, Water %, Area, >Total
    # Legislature: Governor, Legislature, Delegates, Senators, Established
    # Demographics: Population, >Total, >Density, Ethnic Groups, Religion, Official Languages, Demonym(s), GDP (PPP), >Total, >Per Capita
    # Administrative Divisions: Districts`,
    ['Etymology', 'History', 'Government', 'Economy', 'Geography', '- Climate', 'Demographics', 'Culture']],
  ['Places', 'continent', 'Continent', 'continent', 'landmass', `
    []
    Land Area, Entities, Dependencies, Largest City
    # Geography: Highest Point, Lowest Point
    # Demographics: Population, >Total, >Density, Religion, Languages, Demonym(s), GDP (PPP), >Total, >Per Capita`,
    ['Etymology', 'History', 'Geography', '- Topography', '- Climate', 'Biosphere', 'Government', 'Demographics']],
  ['Places', 'river', 'River', 'geography', 'stream canal', `
    []
    Etymology, Nickname
    # Geography: Country, Region, Cities, Source, Mouth
    # Dimensions: Length, Width, Depth, Source Elevation, Basin Size, Discharge
    # Basin Features: River System, Left Tributaries, Right Tributaries, Waterfalls, Bridges, Inland Ports`,
    ['Etymology', 'Course', 'Hydrology', 'History', 'Economy', 'Ecology']],
  ['Places', 'water', 'Lake or Sea', 'geography', 'ocean bay gulf strait water', `
    []
    Etymology, Type
    # Geography: Location, Part of, Basin Countries, Primary Inflows, Primary Outflows, Islands, Trenches, Settlements
    # Dimensions: Surface Area, Maximum Length, Maximum Width, Shore Length, Average Depth, Maximum Depth, Water Volume, Surface Elevation
    # Conditions: Salinity, Surface Temperature, Frozen`,
    ['Etymology', 'Extent', 'Hydrology', 'Geology', 'Ecology', 'History', 'Economy']],
  ['Places', 'mountain', 'Mountain', 'geography', 'range peak volcano hill', `
    []
    Etymology, Type
    # Geography: Country, Region, Parent Range, Borders on
    # Dimensions: Highest Point, Elevation, Prominence, Length, Width, Area
    # Geology: Formed by, Rock Age, Rock Types, Last Eruption
    # Climbing: First Ascent, Easiest Route`,
    ['Etymology', 'Geography', 'Geology', 'Climate', 'Ecology', 'History', 'In Culture']],
  ['Places', 'island', 'Island', 'geography', 'archipelago atoll islands', `
    [] [Location]
    Etymology, Type
    # Geography: Location, Archipelago, Total Islands, Major Islands, Highest Point
    # Dimensions: Area, Length, Width, Coastline, Highest Elevation
    # Administration: Country, Subdivision, Largest Settlement
    # Demographics: Population, >Total, >Density, Ethnic Groups, Languages, Demonym(s)`,
    ['Etymology', 'History', 'Geography', '- Climate', 'Ecology', 'Economy', 'Demographics']],
  ['Places', 'building', 'Building', 'geography', 'palace temple shrine castle fort station bridge monument base landmark', `
    []
    Alternative Names, Type, Architectural Style, Named for
    # Geography: Location, Country
    # Administration: Owner, Tenants, Designations
    # Construction: Architect, Engineer, Main Contractor, Construction Started, Completed, Opened, Renovated, Destroyed, Cost
    # Dimensions: Height, Floor Count, Floor Area, Grounds, Material`,
    ['Etymology', 'History', 'Architecture', 'Use', 'In Culture']],
  ['Places', 'railway', 'Railway', 'geography', 'rail line train metro tram', `
    []
    Type, Status
    # Geography: Country, Locale, Termini, Stations, Connecting Lines
    # Operation: Owner, Operator, Rolling Stock, Operating Speed, Daily Ridership
    # History: Work Began, Opened, Completed, Closed
    # Technical Details: Line Length, Number of Tracks, Track Gauge, Electrification`,
    ['History', 'Route', 'Stations', 'Rolling Stock', 'Operations']],
  // ---- society ----
  ['Society', 'company', 'Company', 'company', 'business corporation zaibatsu bank', `
    [Logo]
    Type, Founded, Founder, Headquarters, Areas Served, Industries, Products
    # Key People: Executive Chairman, President & CEO, Chief Financial Officer
    # Structure: Owner, Parent, Divisions, Subsidiaries, Employees
    # Finances: Revenue, Operating Income, Net Income, Total Assets
    # History: Preceded by, Defunct, Fate, Succeeded by`,
    ['Etymology', 'History', 'Operations', 'Products', 'Corporate Affairs']],
  ['Society', 'religion', 'Religion', 'religion', 'faith church sect cult', `
    []
    # Classification: Type, Theology, Orientation
    # Scripture: Primary Text, Secondary Text, Liturgical Language
    # Administration: Structure, Leadership, Priestly Class, Headquarters
    # History: Founded, Founded at, Founder, Separated from, Separations
    # Demographics: Followers, Majority Region
    # Symbols: Primary, Secondary, Sacred Object`,
    ['Etymology', 'Theology', 'Practices and Rituals', 'Organization', 'History', 'Demographics']],
  ['Society', 'ethnicity', 'Ethnic Group', 'ethnicity', 'people tribe nationality', `
    []
    # Demographics: Population, Regions, Languages, Religion
    # Lineage: Ancestral Homeland, Related Groups, Subgroups`,
    ['Etymology', 'Origins', 'History', 'Culture', 'Language', 'Demographics']],
  ['Society', 'language', 'Language', 'culture', 'dialect script writing', `
    []
    Pronunciation, Era
    # Demographics: Native to, Region, Ethnicity, Native Speakers
    # Classification: Language Family, Early Forms, Standard Forms, Dialects, Writing System
    # Administration: Official Language in, Recognized in, Regulated by`,
    ['History', 'Classification', 'Geographic Distribution', 'Phonology', 'Grammar', 'Writing System', 'Vocabulary']],
  ['Society', 'myth', 'Myth or Deity', 'culture', 'legend god kami folklore mythology', `
    []
    Other Names, Tradition, Type
    # Narrative: Recorded in, Setting, Principal Figures, Including, Preceded by, Followed by
    # Genealogy: Parents, Siblings, Consort, Children
    # Worship: Venerated in, Major Cult Center, Abode, Festivals
    # Symbols: Primary, Secondary, Sacred Object`,
    ['Sources', 'Narrative', 'Variants', 'Interpretation', 'Worship', 'In Culture']],
  ['Society', 'book', 'Book', 'culture', 'novel poem manga play treatise', `
    [Cover]
    Author, Original Title, Language, Genre, Subject, Set in
    # Publication: Country, Publisher, Publication Date, Media Type, Pages, Illustrator, Translator
    # Series: Series, Preceded by, Followed by
    # Reception: Copies Sold, Awards`,
    ['Background', 'Plot', 'Characters', 'Themes', 'Publication History', 'Reception', 'Adaptations']],
  ['Society', 'film', 'Film', 'culture', 'movie cinema newsreel', `
    [Poster]
    Genre, Country, Language, Running Time, Release Date
    # Cast and Crew: Directed by, Produced by, Written by, Based on, Starring, Narrated by, Music by, Cinematography, Edited by
    # Production: Production Company, Distributed by
    # Finances: Budget, Box Office
    # Reception: Awards`,
    ['Plot', 'Cast', 'Production', 'Release', 'Reception', 'Legacy']],
  ['Society', 'newspaper', 'Newspaper', 'culture', 'magazine periodical journal press radio', `
    [Front Page]
    Type, Format, Language, Political Alignment, Headquarters
    # Leadership: Owner, Publisher, Editor-in-Chief
    # Circulation: Country, Circulation, Price, Sister Newspapers
    # History: Founded, Founder, Ceased Publication`,
    ['History', 'Content', 'Editorial Stance', 'Circulation', 'Notable Staff']],
  ['Society', 'university', 'University', 'organization', 'school college academy institute', `
    [Seal]
    Motto, Type, Founded, Founder, Affiliations
    # Geography: Location, Country, Campus
    # Leadership: Chancellor, President, Rector
    # Personnel: Academic Staff, Students, >Undergraduates, >Postgraduates
    # Finances: Endowment
    # Symbols: Colors, Nickname, Mascot`,
    ['History', 'Campus', 'Organization', 'Academics', 'Student Life', 'Notable Alumni']],
  // ---- sport ----
  ['Sport', 'club', 'Football Club', 'sport', 'team soccer', `
    [Crest]
    Full Name, Nickname, Founded, Dissolved, Colors
    # Leadership: Owner, President, Manager, Captain
    # Competition: League, Ground, Capacity
    # Honours: League Titles, Domestic Cups, International Cups
    # Records: Most Appearances, Top Scorer, Biggest Win, Biggest Defeat`,
    ['History', 'Crest and Colors', 'Stadium', 'Supporters', 'Rivalries', 'Players', 'Honours', 'Records']],
  ['Sport', 'stadium', 'Stadium', 'sport', 'arena ground venue', `
    []
    Full Name, Former Names
    # Geography: Location, Country, Public Transit
    # Administration: Owner, Operator, Tenants
    # Construction: Architect, Main Contractor, Groundbreaking, Opened, Renovated, Expanded, Cost
    # Dimensions: Capacity, Field Size, Surface
    # Records: Record Attendance`,
    ['History', 'Structure and Facilities', 'Tenants', 'Notable Matches', 'Transportation']],
  ['Sport', 'national-team', 'National Football Team', 'national-team', 'country side', `
    [Crest]
    Nickname, Association, Confederation, Manager, Captain, Most Caps, Top Scorer, Home Stadium, AFA Code
    # AFA Ranking: Current, Highest, Lowest
    # First International: =
    # Biggest Win: =
    # Biggest Defeat: =
    # World Cup: Appearances, First Appearance, Best Result`,
    ['History', 'Team Image', 'Home Stadium', 'Rivalries', 'Current Squad', 'Records', 'Honours']],
  ['Sport', 'league', 'Football League', 'league', 'division competition', `
    [Emblem]
    Founded, Country, Confederation
    # Structure: Number of Teams, Level on Pyramid, Promotion to, Relegation to
    # Competition: Domestic Cup, Domestic Super Cup, International Cups
    # Records: Reigning Champion, Most Championships, Most Appearances, Top Scorer`,
    ['History', 'Structure', 'Clubs', 'List of Champions', 'Records']],
  ['Sport', 'cup', 'Football Cup', 'cup', 'tournament knockout competition', `
    [Logo]
    Founded, Organizer, Region(s)
    # Structure: Teams, Qualification for, Related Competitions
    # Records: Current Champions, Most Championships, Top Scorer`,
    ['History', 'Format', 'Trophy', 'Winners', 'Records']],
  ['Sport', 'racecourse', 'Racecourse', 'racecourse', 'horse racing track', `
    []
    Founded, Event Type
    # Geography: Location, Country
    # Administration: Owner, Capacity, Course Type, Notable Races
    # Records: Most Wins, Most Races, Record Attendance`,
    ['History', 'Facilities', 'List of Events']],
  ['Sport', 'horse-race', 'Horse Race', 'horse-race', 'derby stakes harness', `
    [Logo]
    Class, Location, Country, Inaugurated, Race Type
    # Race Information: Surface, Distance, Track, Qualification, Weight, Purse
    # Records: Record Time, Most Wins`,
    ['History', 'Course', 'Records', 'Winners']],
  ['Sport', 'national-sport', 'Sport in a Nation', 'sport', 'overview athletics', `
    []
    Country, Governing Body, National Teams
    # Popularity: Most Popular Sports, Largest Stadium
    # Competitions: National Competitions, Club Competitions, International Competitions`,
    ['History', 'Football', 'Other Sports', 'International Competition', 'Stadiums']],
  // ---- other ----
  ['Other', 'list', 'List', 'list', 'table index', '',
    []],
];

/** One item of a rows line as the row the editor and the page read. */
const row = (s) => (s === '||' ? { pair: [{ items: [] }, { items: [] }] }
  : s === '=' ? { value: '' }
  : s === '@' ? { office: '', term: '' }
  : { label: s.replace(/^>/, ''), value: '', sub: s.startsWith('>') });

function parse(id, text) {
  const out = [];
  let sections = false;
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (line.startsWith('[')) { out.push(...[...line.matchAll(/\[([^\]]*)\]/g)].map((m) => ({ image: '', caption: m[1] }))); continue; }
    const [, name, items] = line.match(/^(?:# ([^:]+): )?(.*)$/);
    if (name) { out.push({ section: name }); sections = true; }
    else if (sections) throw new Error(`Template ${id}: rows outside a section after one: ${line}`);
    out.push(...items.split(', ').map(row));
  }
  return out;
}

export const TEMPLATES = LIST.map(([group, id, name, type, also, rows, heads]) => ({ group, id, name, type, also, rows: parse(id, rows), heads }));
