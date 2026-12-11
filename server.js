const express = require("express");
const nunjucks = require("nunjucks");
const path = require("path");
const fs = require("fs");
const multiparty = require("multiparty");
const cookieParser = require("cookie-parser");
const mongodb = require("mongodb");
const mongoose = require("mongoose");
const expressWs = require("express-ws");
const session = require("express-session");
const { MONGODB, SESSION } = require("./.env");
const hash = require("pbkdf2-password")();

const app = express();
const PORT = process.env.PORT || 3000;

/*
Connect to database
*/
const uri = `mongodb+srv://${MONGODB.user}:${MONGODB.login}@${MONGODB.cluster}/TempoDanceCrew?retryWrites=true&w=majority`;
const client = new mongodb.MongoClient(uri);

/*
Register nunjucks
*/
nunjucks.configure([
    path.join(__dirname, "views"),
    path.join(__dirname, "pages")
], {
    autoescape: true,
    express: app,
    noCache: true
});

/*
Middleware
*/
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.text());
app.use(cookieParser(SESSION.secret));
app.use(session({
    secret: SESSION.secret
}));

/*
Mongoose schema validation
*/
//Setlists collection schema validation
const setSchema = new mongoose.Schema({
    song: {
        type: String,
        required: true,
        trim: true
    },
    artist: {
        type: String,
        required: true,
        trim: true,
        //only letters allowed
        match: /^[A-Za-z]+$/
    },
    concept: {
        type: String,
        required: true,
        trim: true,
        //only letters allowed
        match: /^[A-Za-z]+$/
    }
});

const SetlistRules = mongoose.model("setlist", setSchema);

/*
Mongoose schema validation
*/
//Users collection schema validation
const userSchema = new mongoose.Schema({
    username: {
        type: String,
        required: true,
        trim: true,
        unique: true
    },
    email: {
        type: String,
        trim: true
    },
    name: {
        type: String,
        required: true,
        trim: true
    },
    role: {
        type: String,
        required: true,
        trim: true
    },
    memberSince: {
        type: Date,
        required: true
    },
    hash: {
        type: String,
        required: true
    },
    salt: {
        type: String,
        required: true
    }
}, {
    statics: {
        //verify user password with encoded password in database
        authenticate(user, pw, cb) {
            this.findOne({
                //users can login with username or email
                $or: [
                    { username: user },
                    { email: user }
                ]
            }).then(function (doc) {
                //no matching users found
                if (!doc) {
                    return cb(null);
                }
                //hash password using saved salt
                hash({ password: pw, salt: doc.salt }, function (err, pass, salt, hashed) {
                    if (err) {
                        console.error("Password verification failed:", err);
                        return cb(null);
                    }
                    //return profile if everything matches
                    if (hashed === doc.hash) {
                        let memberSince = "Not provided";
                        if (doc.memberSince) {
                            memberSince = new Date(doc.memberSince).toLocaleDateString();
                        }
                        return cb({
                            username: doc.username,
                            email: doc.email,
                            name: doc.name,
                            role: doc.role,
                            memberSince
                        });
                    }
                    return cb(null);
                });
            }).catch(function (err) {
                console.error("Authentication error:", err);
                return cb(null);
            });
        }
    }
});

const UserRules = mongoose.model("user", userSchema, "members");

/*
Static files
*/
//serve static files from different directories
app.use(express.static(path.join(__dirname, "images")));
app.use(express.static(path.join(__dirname, "styles")));
app.use(express.static(path.join(__dirname, "public")));
app.use(express.static(path.join(__dirname, "docs")));

/*
Routing and rendering of server pages
*/
//socials links will be used in: /home
const socials = [
    { name: "Instagram", url: "https://www.instagram.com" },
    { name: "TikTok", url: "https://www.tiktok.com/en/" },
    { name: "Facebook", url: "https://www.facebook.com" }
];

app.get("/", (req, res) => {
    res.render("home.html", {
        activePage: "home",
        socials
    });
});

app.get("/home", (req, res) => {
    res.render("home.html", {
        activePage: "home",
        socials
    });
})

app.get("/account", (req, res) => {
    //leave profile page oppen in account if logged in
    if (req.session.user) {
        return res.redirect("/profile");
    }
    res.render("account.html", {
        activePage: "account",
        pageTitle: "My Tempo Account"
    });
})

app.get('/application', (req, res) => {
    res.render("application.html", {
        activePage: "application",
        pageTitle: "Tempo Application"
    });
})

app.get('/feedback', (req, res) => {
    res.render("feedback.html", {
        activePage: "feedback",
        pageTitle: "Feedback"
    });
})

/*
Authentication
*/
function restrict(req, res, next) {
    if (req.session.user) {
        next();
    } else {
        req.session.error = "Access denied";
        res.redirect("/account")
    }
}

/* 
Restricted page
*/
//protected page uses authentication to log only registered users in
app.get('/profile', restrict, (req, res) => {
    res.render("profile.html", {
        activePage: "account",
        pageTitle: "Profile",
        profile: req.session.user
    });
})

/*
Login handler
*/
app.get("/login", (req, res) => {
    res.render("login.njk", {
        activePage: "account",
        socials
    });
})

//verify username and password exists in database
app.post("/login", async (req, res) => {
    const username = String((req.body.user));
    const password = String((req.body.psw));

    //require both user and password for login
    if (!username || !password) {
        return res.json({ message: "Username and password are required" });
    }

    try {
        await mongoose.connect(uri);
    } catch (err) {
        console.error("Connection failed ", err);
        return res.json({ message: "Unable to log in. Please try again." });
    }

    UserRules.authenticate(username, password, function (authUser) {
        if (!authUser) {
            return res.json({ message: "Invalid username or password" });
        }
        //generate new login session 
        req.session.regenerate(function (err) {
            if (err) {
                console.error("Session not created:", err);
                return res.json({ message: "Unable to log in" });
            }
            req.session.user = authUser;
            //extra cookie stores current username logged
            res.cookie("tempoUser", authUser.username, {
                signed: true
            });
            return res.json({ message: "Login successful" });
        });
    });
});


/*
Logout handler
*/
//destroy session and erase cookies upon logout
app.post("/logout", (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error("Logout failed:", err);
            return res.send("Unable to log out");
        }
        res.clearCookie("signedCookie", { path: "/" });
        res.clearCookie("user", { path: "/" });
        res.clearCookie("tempoUser", { path: "/" });
        res.clearCookie("connect.sid", { path: "/" });
        return res.redirect("/account");
    });
});

/*
Sign up handler
*/
app.get('/signup', (req, res) => {
    res.render("signup.njk", {
        activePage: "account",
        pageTitle: "My Tempo Account"
    });
});
//create a new account, validating all fields and hashing the password
app.post("/signup", async (req, res) => {
    const username = String((req.body.user))
    const email = String((req.body.email))
    const name = String((req.body.name))
    const role = String((req.body.role))
    const password = String((req.body.psw));

    if (!username || !email || !name || !role || !password) {
        return res.json({
            message: "All fields are required"
        });
    }

    //prevent duplicate usernames in database
    try {
        await mongoose.connect(uri);
        const savedUser = await UserRules.findOne({ username });
        if (savedUser) {
            return res.json({ message: "Username already exists" });
        }

        //generate new hash and salt for the password
        hash({ password }, async (err, pass, salt, hashed) => {
            if (err) {
                console.error("Password hashing failed:", err);
                return res.json({ message: "Unable to create account" });
            }
            //validate entered information against user schema
            try {
                const newUser = new UserRules({
                    username,
                    email,
                    name,
                    role,
                    memberSince: new Date(),
                    hash: hashed,
                    salt
                });
                await newUser.save()

                //log user into a new session (redirect to profile page)
                req.session.regenerate((err) => {
                    if (err) {
                        console.error("Session creation failed:", err);
                        return res.json({ message: "Account created, please log in." });
                    }
                    req.session.user = {
                        username: newUser.username,
                        email: newUser.email,
                        name: newUser.name,
                        role: newUser.role,
                        memberSince: newUser.memberSince.toLocaleDateString()
                    };
                    //extra cookie stores current username created
                    res.cookie("tempoUser", newUser.username, {
                        signed: true
                    });
                    return res.json({ message: "Account created successfully" });
                });
            } catch (err) {
                console.error("Signup failed:", err);
                return res.json({ message: "Unable to create account" });
            }
        });
    } catch (err) {
        console.error("Signup failed:", err);
        return res.json({ message: "Unable to create account" });
    }
});

/*
Write in Database Collection Setlists
*/
//write new setlists in database collection as long as they don't exist already
app.post('/setlists', async (req, res) => {
    await client.connect();
    const col = client.db("TempoDanceCrew").collection("setlists");

    const { song, artist, concept } = req.body;
    const setEntry = { song, artist, concept };

    //check validation rules
    const doc = new SetlistRules(setEntry);
    try {
        await doc.validate();
    } catch (err) {
        return res.json({
            message: "Invalid. Only letters allowed in artist or concept fields"
        })
    }
    //if validation passes, update DB
    const set = await col.findOneAndUpdate(
        { song: doc.song, artist: doc.artist },
        { $set: { song: doc.song, artist: doc.artist, concept: doc.concept } },
        { upsert: true, returnDocument: "after" }
    );

    res.json({
        message: "Form submitted successfully"
    });
    console.log(`Added setlist: ${JSON.stringify(set)}`);

});

/*
Find in Database, Collection Setlists
*/
//find if user entered keyword exists in database
app.post('/setlists/search', async (req, res) => {
    await client.connect();
    const col = client.db("TempoDanceCrew").collection("setlists");
    await col.createIndex({ song: "text", artist: "text", concept: "text" });

    const query = (req.body.query);
    const cursor = await col.find({
        $text: { $search: query }
    }).toArray();

    //message if no serults match: 
    if (cursor.length === 0) {
        return res.json({
            findMessage: "No match found"
        })
    }

    //message if matching results are found: 
    let result = "";
    for (const item of cursor) {
        result += `\nSong: ${item.song} - Artist: ${item.artist} - Concept: ${item.concept}\n`;
    }
    res.json({
        findMessage: `Results retrieved successfully\n${result}`
    });
    console.log(`Results: ${result}`);
});

/*
Write in Database, Collection Feedback 
*/
//new feedback document added to database, submit message accordingly
app.post('/thanks', async (req, res) => {
    await client.connect();
    const col = client.db("TempoDanceCrew").collection("feedback");

    const { name, age, email, phone, comments } = req.body;
    const ageNum = Number(age);
    try {
        await col.insertOne({
            name,
            age: ageNum,
            email,
            phone,
            comments,
            submitted: new Date()
        })

        res.json({
            message: "Thank you for submitting the form, we will be in contact shortly!"
        });
        //uses validation from MongoDB only
    } catch (err) {
        console.log("Form not submitted");
        return res.json({
            message: "Form not submitted, please check your entries"
        })
    }
});

/*
Query parameters
*/
//display different kinds of photos based on url
app.get('/album', (req, res) => {
    const type = req.query.type;
    //redirect user to the different pages containing the photos they requested
    if (type === "groups") {
        res.render("groupPhotos.html", {
            activePage: "album",
            pageTitle: "Group Photos"
        });
    } else if (type === "performances") {
        res.render("perfPhotos.html", {
            activePage: "album",
            pageTitle: "Performances"
        });
    } else {
        res.render("album.html", {
            activePage: "album",
            pageTitle: "Media"
        });
    }
});

/*
Route parameters
*/
//let user download the recruitment form from the server
app.get('/public/:filename', (req, res) => {
    let file = req.params.filename;
    let filepath = path.join(__dirname, "public", file);
    //check if file actually exists
    if (!fs.existsSync(filepath)) {
        res.status(404).sendFile(__dirname + '/pages/404.html');
        return;
    }
    //if an error occurs display the error message
    res.download(filepath, file, (err) => {
        if (err) {
            console.log("Download error");
            res.write(`Error downloading the file ${file}`)
            res.end();
        }
    })
});

/*
Handle form data (application form)
Ajax implementation to prevent page to reload using Fetch in application page
*/
//fields that are accepted
const validFields = {
    name: " ",
    dob: " ",
    email: " ",
    phone: " ",
    myFile: "application/pdf"
};

//let user upload forms to docs folder in the server
app.get('/application/form', (req, res) => {
    res.sendFile(path.join(__dirname, "pages", "application.html"))
});

app.post('/submitted', (req, res) => {
    let form = new multiparty.Form({ autoFields: true });
    let invalidFileType = false;

    //check the fields of the form to be uploaded
    form.on("field", (name, value) => {
        Object.keys(validFields).forEach((valid_name) => {
            if (valid_name === name) {
                validFields[valid_name] = value;
            }
        });
    });

    //check if file has the correct name, type and size
    form.on("part", (part) => {
        console.log(part.headers);
        if (part.headers["content-type"] !== "application/pdf") {
            invalidFileType = true;
            part.resume();
            return
        }
        if (part.name !== "myFile") {
            part.resume();
            return
        }

        //save file in docs folder
        part.pipe(fs.createWriteStream(path.join(__dirname, "./docs", part.filename)));
        console.log("File saved");
    });

    //send message about submitted form without reloading the page
    form.on("close", () => {
        if (invalidFileType) {
            res.status(400).json({
                message: "Invalid file type, must be PDF"
            });
            return;
        }

        res.json({
            message: "Form submitted successfully"
        });
    });
    //body parser
    form.parse(req);
});

/*
Custom codes
*/
//custom 404
app.use((req, res) => {
    res.status(404).sendFile(__dirname + '/pages/404.html');
});

//custom 500
app.use((req, res) => {
    res.status(500).sendFile(__dirname + '/pages/500.html');
})

/*
Course website appearance
*/
//let image and name be displayed in classroom server
app.get('/api/getImage', (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.sendFile(path.join(__dirname, "images", "banner.jpeg"));
});

app.get('/api/getName', (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.json({ name: 'Tempo' });
});

/*
Console
*/
app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on port ${PORT}`);
});


