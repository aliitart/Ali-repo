const express = require("express");
const nunjucks = require("nunjucks");
const path = require("path");
const fs = require("fs");
const multiparty = require("multiparty");
const cookieParser = require("cookie-parser");
const mongodb = require("mongodb");
const mongoose = require("mongoose");
const expressWs = require("express-ws");
const { MONGODB, SESSION } = require("./.env");

/*
Connect to database
*/
const uri = `mongodb+srv://${MONGODB.user}:${MONGODB.login}@${MONGODB.cluster}/?retryWrites=true&w=majority`;
const client = new mongodb.MongoClient(uri);

const app = express();
const session = require("express-session");
const PORT = process.env.PORT || 3000;

/*
Register websocket
*/
const ws_app = expressWs(app);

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
app.use(cookieParser("secretCookie"));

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
    res.cookie("signedCookie", "member1", { signed: true });
    res.cookie("user", "User");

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

// protected page
app.get('/profile', (req, res) => {
    // validate user via cookie
    // validate user auth
    // si todo está ok, continuar...
    // si usuario no existe, redirect

    res.render("profile.html", {
        activePage: "account",
        pageTitle: "Profile",
        profile: {}
    });
})

app.get("/deleteCookies", (req, res) => {
    res.clearCookie("user");
    res.clearCookie("signedCookie");
    res.redirect("/account")
});

/*
Log in handler
Ajax implementation to prevent page to reload usising Fetch in account and home pages
*/
//check if login is valid by testing it against a provided password
app.post('/login', (req, res) => {
    const password = req.body.psw;
    const validPassword = "123";
    //show different messages without reloading the page
    if (password === validPassword) {
        res.send(JSON.stringify({
            message: "Log in Success "
        }))
    } else {
        res.send(JSON.stringify({
            message: "Incorrect Password"
        }))
    }
})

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


